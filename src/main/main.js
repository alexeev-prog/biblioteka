import {
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  app,
  dialog,
  globalShortcut,
  ipcMain,
  nativeImage,
  nativeTheme,
  powerMonitor,
  protocol,
  screen,
  shell
} from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_HOST, APP_ID, APP_PROTOCOL } from '../shared/constants.js';
import { diffCalendarDays, endOfDayMs, isValidDayKey, startOfDayMs, toDayKey } from '../shared/date.js';
import { formatDuration } from '../shared/format.js';
import { inferCategory, matchesRule, validateCategories } from '../shared/categories.js';
import { AtspiWatcher } from './atspi-watcher.js';
import { ExportService, FORMATS } from './exporter.js';
import { FocusService } from './focus.js';
import { ensureDir } from './fs-utils.js';
import * as gnome from './gnome.js';
import { createLogger } from './logger.js';
import { iconPath, RENDERER_DIR, SHARED_DIR, SRC_DIR, resolveDataDir } from './paths.js';
import { ReminderService } from './reminders.js';
import { ScheduleStore } from './schedule.js';
import { SettingsStore } from './settings.js';
import { SqliteEntryStore } from './sqlite-store.js';
import { Tracker } from './tracker.js';
import { UpdateService } from './updater.js';
import { WindowProvider } from './window-provider.js';

const isSmoke = process.argv.some((arg) => arg.startsWith('--smoke='));
const smokeArg = process.argv.find((arg) => arg.startsWith('--smoke='));
const smokeDir = smokeArg ? path.resolve(smokeArg.slice('--smoke='.length)) : '';
const smokeOnboarding = process.argv.includes('--smoke-onboarding');
const startHiddenArg = process.argv.includes('--hidden');
const isDev = process.argv.includes('--dev') || !app.isPackaged;

app.setName('Biblioteka');
app.setAppUserModelId(APP_ID);
try {
  app.setDesktopName('biblioteka.desktop');
} catch {
  // Not supported on every platform.
}

const dataDir = resolveDataDir(app);
app.setPath('userData', dataDir);
try {
  app.setPath('sessionData', path.join(app.getPath('cache'), 'biblioteka'));
} catch {
  // Keep Electron's default location if the cache path is unavailable.
}

app.commandLine.appendSwitch('class', 'Biblioteka');
if (!app.commandLine.hasSwitch('lang')) app.commandLine.appendSwitch('lang', 'ru');
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
  if (String(process.env.XDG_SESSION_TYPE || '').toLowerCase() === 'wayland') {
    app.commandLine.appendSwitch('enable-features', 'GlobalShortcutsPortal');
  }
}

protocol.registerSchemesAsPrivileged([{
  scheme: APP_PROTOCOL,
  privileges: {
    standard: true,
    secure: true,
    supportFetchAPI: true,
    stream: true
  }
}]);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ico': 'image/x-icon'
};

let logger = null;
let mainWindow = null;
let tray = null;
let settingsStore = null;
let entryStore = null;
let scheduleStore = null;
let reminderService = null;
let tracker = null;
let provider = null;
let atspiWatcher = null;
let focusService = null;
let exportService = null;
let updateService = null;
let currentSettings = null;
let shortcutRegistered = false;
let isQuitting = false;
let shutdownComplete = false;
let shutdownPromise = null;
let rendererReady = false;
let pendingEvents = [];
let revision = 0;
let intervals = [];
let pendingEntryDays = new Set();
let entryBroadcastTimer = null;
let trayMenuTimer = null;
let windowSaveTimer = null;
let integrationCache = null;
let trayHintScheduled = false;
let lastTrayTooltip = '';
let zoomPersistTimer = null;
const activeNotifications = new Set();
const allowedPaths = new Set();

const appInfo = () => ({
  isPackaged: app.isPackaged,
  execPath: process.execPath,
  appPath: app.getAppPath(),
  appImage: process.env.APPIMAGE || ''
});

function resolvedTheme() {
  return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
}

function backgroundColor() {
  return resolvedTheme() === 'dark' ? '#0f1214' : '#f4f5f6';
}

function broadcast(event) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!rendererReady || mainWindow.webContents.isLoadingMainFrame()) {
    pendingEvents.push(event);
    if (pendingEvents.length > 120) pendingEvents.splice(0, pendingEvents.length - 120);
    return;
  }
  mainWindow.webContents.send('app:event', event);
}

function flushPendingEvents() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const queue = pendingEvents;
  pendingEvents = [];
  for (const event of queue) {
    mainWindow.webContents.send('app:event', event);
  }
}

function broadcastToast(kind, message) {
  broadcast({ type: 'toast', kind, message });
}

function broadcastTheme() {
  broadcast({ type: 'theme', theme: resolvedTheme(), source: currentSettings?.theme || 'system' });
}

function scheduleWindowSave() {
  clearTimeout(windowSaveTimer);
  windowSaveTimer = setTimeout(() => {
    saveWindowState().catch((error) => logger?.warn('Не удалось сохранить размер окна', error));
  }, 700);
}

async function saveWindowState() {
  if (!settingsStore || !mainWindow || mainWindow.isDestroyed()) return;
  const maximized = mainWindow.isMaximized();
  const bounds = mainWindow.getNormalBounds();
  if (!bounds || bounds.width < 600 || bounds.height < 400) return;
  currentSettings = await settingsStore.patch({
    window: {
      width: bounds.width,
      height: bounds.height,
      maximized
    }
  });
}

function trusted(event) {
  const url = event.senderFrame?.url || '';
  return url.startsWith(`${APP_PROTOCOL}://${APP_HOST}/`);
}

function handle(channel, handler) {
  ipcMain.handle(channel, async (event, payload) => {
    if (!trusted(event)) throw new Error('Доступ запрещён');
    return handler(payload, event);
  });
}

function asObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Некорректные данные запроса');
  return value;
}

function asString(value, field = 'значение', max = 400) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Укажите ${field}`);
  return value.trim().slice(0, max);
}

function asBoolean(value, fallback = false) {
  return typeof value === 'boolean' ? value : fallback;
}

function asDayKey(value) {
  if (!isValidDayKey(value)) throw new Error('Некорректная дата');
  return value;
}

function asRange(payload) {
  const data = asObject(payload);
  const fromKey = asDayKey(data.fromKey);
  const toKey = asDayKey(data.toKey);
  if (fromKey > toKey) throw new Error('Начало периода позже окончания');
  const days = diffCalendarDays(fromKey, toKey) + 1;
  if (days > 800) throw new Error('Слишком большой период');
  return { fromKey, toKey };
}

function clampZoomFactor(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  return Math.min(1.6, Math.max(0.8, Math.round(number * 100) / 100));
}

function applyZoomToWindow(factor) {
  const next = clampZoomFactor(factor);
  if (mainWindow && !mainWindow.isDestroyed()) {
    const current = mainWindow.webContents.getZoomFactor();
    if (Math.abs(current - next) > 0.001) mainWindow.webContents.setZoomFactor(next);
  }
  return next;
}

function persistZoom(factor) {
  clearTimeout(zoomPersistTimer);
  zoomPersistTimer = setTimeout(async () => {
    if (!settingsStore) return;
    const zoom = Math.round(clampZoomFactor(factor) * 100);
    if (currentSettings?.ui?.zoom === zoom) return;
    try {
      const next = await settingsStore.patch({ ui: { zoom } });
      currentSettings = next;
      broadcast({ type: 'settings', settings: next, revision: ++revision });
    } catch (error) {
      logger?.warn('Не удалось сохранить масштаб интерфейса', error);
    }
  }, 350);
}

async function createWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    showWindow();
    return mainWindow;
  }
  const primary = screen.getPrimaryDisplay();
  const workArea = primary.workArea;
  const width = Math.min(currentSettings.window.width, workArea.width - 40);
  const height = Math.min(currentSettings.window.height, workArea.height - 40);
  const win = new BrowserWindow({
    width: Math.max(960, width),
    height: Math.max(640, height),
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'Biblioteka',
    icon: iconPath(512),
    backgroundColor: backgroundColor(),
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: process.platform === 'darwin' ? { x: 18, y: 18 } : undefined,
    webPreferences: {
      preload: path.join(path.dirname(fileURLToPath(import.meta.url)), 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      devTools: isDev,
      backgroundThrottling: false
    }
  });
  mainWindow = win;
  applyZoomToWindow((currentSettings.ui?.zoom || 100) / 100);
  rendererReady = false;
  pendingEvents = [];

  win.on('page-title-updated', (event) => event.preventDefault());
  win.on('resize', scheduleWindowSave);
  win.on('move', scheduleWindowSave);
  win.on('maximize', scheduleWindowSave);
  win.on('unmaximize', scheduleWindowSave);

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(`${APP_PROTOCOL}://${APP_HOST}/`)) event.preventDefault();
  });
  win.webContents.on('will-attach-webview', (event) => event.preventDefault());
  win.webContents.on('render-process-gone', (_event, details) => {
    logger?.error('Процесс интерфейса завершился', details);
    if (!isQuitting) {
      dialog.showMessageBox(win, {
        type: 'error',
        title: 'Biblioteka',
        message: 'Интерфейс перезапустился',
        detail: 'Записи сохранены. Нажмите «Перезагрузить», чтобы продолжить.',
        buttons: ['Перезагрузить', 'Выход'],
        defaultId: 0,
        cancelId: 1
      }).then((result) => {
        if (result.response === 0) win.reload();
        else quitApp();
      }).catch(() => {});
    }
  });
  win.webContents.on('unresponsive', () => {
    logger?.warn('Интерфейс не отвечает');
  });
  win.webContents.on('console-message', (...args) => {
    const first = args[0];
    if (first && typeof first === 'object' && 'message' in first) {
      if (first.level === 'error' || first.level === 3) logger?.warn('renderer:', first.message);
      return;
    }
    if (args[1] === 3 || args[1] === 'error') logger?.warn('renderer:', args[2]);
  });

  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const modifier = process.platform === 'darwin' ? input.meta : input.control;
    if (modifier && input.key.toLowerCase() === 'q') {
      event.preventDefault();
      quitApp();
      return;
    }
    if (modifier && (input.key === '+' || input.key === '=' || input.key === 'Add')) {
      event.preventDefault();
      persistZoom(applyZoomToWindow(win.webContents.getZoomFactor() + 0.1));
      return;
    }
    if (modifier && (input.key === '-' || input.key === 'Subtract')) {
      event.preventDefault();
      persistZoom(applyZoomToWindow(win.webContents.getZoomFactor() - 0.1));
      return;
    }
    if (modifier && input.key === '0') {
      event.preventDefault();
      persistZoom(applyZoomToWindow(1));
      return;
    }
    if (input.key === 'F11') {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
      return;
    }
    if (isDev && modifier && input.shift && input.key.toLowerCase() === 'i') {
      event.preventDefault();
      win.webContents.toggleDevTools();
    }
  });

  win.webContents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
    if (isMainFrame && !isInPlace) rendererReady = false;
  });

  win.webContents.on('did-finish-load', () => {
    applyZoomToWindow((currentSettings.ui?.zoom || 100) / 100);
    if (smokeDir) win.show();
  });

  win.webContents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return;
    logger?.error(`Не удалось загрузить интерфейс: ${description} (${code}) ${url}`);
    dialog.showErrorBox('Biblioteka не запустилась', `Не удалось загрузить интерфейс.\n${description}\n\nЛог: ${logger?.file || ''}`);
  });

  if (currentSettings.window.maximized) win.maximize();

  win.once('ready-to-show', () => {
    if (smokeDir) {
      win.showInactive();
      win.focus();
      return;
    }
    const shouldHide = startHiddenArg
      && currentSettings.onboarding.done
      && currentSettings.startup.closeToTray
      && canBackground();
    if (!shouldHide) {
      win.show();
      win.focus();
    }
  });

  win.on('close', (event) => {
    saveWindowState().catch(() => {});
    if (isQuitting) return;
    if (currentSettings.startup.closeToTray && canBackground()) {
      event.preventDefault();
      win.hide();
      maybeShowTrayHint();
    }
  });

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
    rendererReady = false;
    pendingEvents = [];
  });

  await win.loadURL(`${APP_PROTOCOL}://${APP_HOST}/renderer/index.html`);
  if (smokeDir) {
    setTimeout(() => {
      import('./smoke.js')
        .then((module) => module.runSmoke({
          win,
          outDir: smokeDir,
          logger,
          onboarding: smokeOnboarding,
          focusService,
          settings: currentSettings
        }))
        .then(() => quitApp())
        .catch((error) => {
          logger?.error('Smoke test failed', error);
          quitApp();
        });
    }, 900);
  }
  return win;
}

function showWindow(route = null) {
  if (route) {
    broadcast({ type: 'navigate', route });
  }
  if (!app.isReady()) return;
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow().catch((error) => logger?.error('Не удалось создать окно', error));
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function canBackground() {
  if (shortcutRegistered || tray) return true;
  return false;
}

function maybeShowTrayHint() {
  if (trayHintScheduled || !currentSettings) return;
  if (currentSettings.startup.trayHintShown) return;
  trayHintScheduled = true;
  const shortcut = currentSettings.startup.shortcut || 'CommandOrControl+Shift+B';
  notify({
    title: 'Biblioteka работает в фоне',
    body: `Запись продолжается. Открыть окно: ${shortcut.replace('CommandOrControl', 'Ctrl')} или значок в трее.`
  });
  settingsStore.patch({ startup: { trayHintShown: true } })
    .then((settings) => { currentSettings = settings; })
    .catch((error) => logger?.warn('Не удалось сохранить подсказку трея', error));
}

function notify({ title, body, route = null, urgency = 'normal' } = {}) {
  if (!currentSettings?.notifications.enabled) return;
  if (!Notification.isSupported()) {
    logger?.warn('Уведомления не поддерживаются системой');
    return;
  }
  try {
    const notification = new Notification({
      title: String(title || 'Biblioteka').slice(0, 120),
      body: String(body || '').slice(0, 500),
      icon: iconPath(256),
      urgency
    });
    activeNotifications.add(notification);
    notification.on('click', () => {
      showWindow(route);
      activeNotifications.delete(notification);
    });
    notification.on('close', () => activeNotifications.delete(notification));
    notification.show();
  } catch (error) {
    logger?.warn('Не удалось показать уведомление', error);
  }
}

function sendCommand(command, payload = {}) {
  showWindow();
  broadcast({ type: 'command', command, ...payload });
}

function registerShortcut(settings) {
  globalShortcut.unregisterAll();
  shortcutRegistered = false;
  const accelerator = settings.startup.shortcut;
  if (isSmoke || !settings.startup.shortcutEnabled || !accelerator) return false;
  try {
    shortcutRegistered = globalShortcut.register(accelerator, () => showWindow());
  } catch (error) {
    logger?.warn('Не удалось зарегистрировать глобальное сочетание', error);
  }
  if (!shortcutRegistered) logger?.warn(`Глобальное сочетание ${accelerator} недоступно`);
  return shortcutRegistered;
}

async function setAutostartSystem(enabled) {
  if (process.platform === 'linux') {
    return gnome.setAutostart(enabled, appInfo());
  }
  if (process.platform === 'win32' || process.platform === 'darwin') {
    app.setLoginItemSettings({ openAtLogin: enabled, args: ['--hidden'] });
    return { ok: true, enabled };
  }
  return { ok: false, message: 'Автозапуск не поддерживается на этой платформе.' };
}

async function applySettings(previous, next) {
  const prev = previous || next;
  currentSettings = next;
  if (nativeTheme.themeSource !== next.theme) nativeTheme.themeSource = next.theme;
  applyZoomToWindow((next.ui?.zoom || 100) / 100);
  tracker?.setSettings(next);
  if (prev.tracking.enabled !== next.tracking.enabled) {
    await tracker?.setEnabled(next.tracking.enabled);
  }
  if (prev.tracking.provider !== next.tracking.provider) {
    await provider?.configure(next);
    tracker?.setProviderInfo(provider?.status || null);
    integrationCache = null;
    broadcast({ type: 'integration', status: await integrationStatus(true) });
  }
  const shortcutChanged = prev.startup.shortcut !== next.startup.shortcut
    || prev.startup.shortcutEnabled !== next.startup.shortcutEnabled;
  if (shortcutChanged) {
    registerShortcut(next);
    integrationCache = null;
    broadcast({ type: 'shortcut', registered: shortcutRegistered });
    broadcast({ type: 'integration', status: await integrationStatus(true) });
  }
  if (prev.startup.autostart !== next.startup.autostart) {
    try {
      const result = await setAutostartSystem(next.startup.autostart);
      if (result && result.ok === false) {
        broadcastToast('warning', result.message || 'Не удалось изменить автозапуск');
      }
    } catch (error) {
      logger?.warn('Не удалось изменить автозапуск', error);
      broadcastToast('warning', 'Не удалось изменить автозапуск');
    }
    integrationCache = null;
    broadcast({ type: 'integration', status: await integrationStatus(true) });
  }
  rebuildTrayMenu();
  broadcastTheme();
}

async function updateSettings(partial) {
  const previous = currentSettings;
  let next = await settingsStore.patch(partial);
  if (next.startup.autostart && !next.startup.closeToTray) {
    next = await settingsStore.patch({ startup: { closeToTray: true } });
  }
  await applySettings(previous, next);
  broadcast({ type: 'settings', settings: next, revision: ++revision });
  return next;
}

function trayTooltip() {
  const status = tracker?.status();
  let base = 'Biblioteka';
  if (!status) return base;
  if (status.manual) {
    base += ` · задача: ${status.manual.title}`;
  } else if (status.mode === 'active') {
    base += ' · идёт запись';
  } else if (!status.enabled) {
    base += ' · запись на паузе';
  } else if (status.mode === 'idle') {
    base += ' · нет активности';
  } else {
    base += ' · ожидание';
  }
  if (focusService?.get().active) base += ' · фокус';
  return base;
}

function updateTrayTooltip() {
  if (!tray) return;
  const text = trayTooltip();
  if (text === lastTrayTooltip) return;
  lastTrayTooltip = text;
  try {
    tray.setToolTip(text);
  } catch {
    // Tray may have been destroyed.
  }
}

function scheduleTrayMenu() {
  clearTimeout(trayMenuTimer);
  trayMenuTimer = setTimeout(() => rebuildTrayMenu(), 250);
}

function rebuildTrayMenu() {
  if (!tray) return;
  const status = tracker?.status();
  const enabled = Boolean(currentSettings?.tracking.enabled);
  const focus = focusService?.get();
  const menu = Menu.buildFromTemplate([
    { label: 'Открыть Biblioteka', click: () => showWindow() },
    { label: 'Быстрые действия…', click: () => sendCommand('quick-actions') },
    { type: 'separator' },
    { label: 'Статистика', click: () => showWindow('#/stats') },
    { label: 'Расписание', click: () => showWindow(`#/schedule/${toDayKey()}`) },
    { type: 'separator' },
    {
      label: status?.manual ? `Задача: ${status.manual.title}` : (enabled ? 'Пауза записи' : 'Продолжить запись'),
      click: async () => {
        try {
          await updateSettings({ tracking: { enabled: !enabled } });
          tracker?.tick().catch(() => {});
        } catch (error) {
          logger?.warn('Не удалось переключить запись', error);
        }
      }
    },
    { label: 'Начать задачу…', click: () => sendCommand('manual-start') },
    {
      label: focus?.active ? `Фокус: ${focus.title}` : 'Фокус 25 минут',
      click: async () => {
        try {
          if (focus?.active) {
            showWindow('#/focus');
          } else {
            focusService.start({ minutes: 25, title: 'Фокус' });
            showWindow('#/focus');
          }
        } catch (error) {
          logger?.warn('Не удалось включить фокус', error);
        }
      }
    },
    { label: 'Новая запись…', click: () => sendCommand('new-entry') },
    { type: 'separator' },
    { label: 'Пройти знакомство заново', click: () => sendCommand('restart-onboarding') },
    { label: 'Настройки', click: () => showWindow('#/settings') },
    { type: 'separator' },
    { label: 'Выход', click: () => quitApp() }
  ]);
  try {
    tray.setContextMenu(menu);
  } catch (error) {
    logger?.warn('Не удалось обновить меню трея', error);
  }
  updateTrayTooltip();
}

function createTray() {
  if (isSmoke) return;
  try {
    const image = nativeImage.createFromPath(iconPath(32));
    if (image.isEmpty()) throw new Error('Иконка трея не найдена');
    if (process.platform === 'darwin') image.setTemplateImage(true);
    tray = new Tray(image);
    tray.setToolTip('Biblioteka');
    tray.on('click', () => showWindow());
    rebuildTrayMenu();
  } catch (error) {
    tray = null;
    logger?.warn('Трей недоступен', error.message);
  }
}

async function integrationStatus(force = false) {
  if (!force && integrationCache && Date.now() - integrationCache.time < 2500) {
    return integrationCache.value;
  }
  let value;
  if (process.platform === 'linux') {
    value = await gnome.getIntegrationStatus(appInfo());
  } else {
    let login = { openAtLogin: false };
    try {
      login = app.getLoginItemSettings();
    } catch {
      login = { openAtLogin: false };
    }
    value = {
      session: {
        platform: process.platform,
        desktop: '',
        sessionType: '',
        isLinux: false,
        isGnome: false,
        isWayland: false
      },
      autostart: { enabled: Boolean(login.openAtLogin), path: null },
      desktopEntry: { installed: false, path: null },
      extension: null,
      paths: {}
    };
  }
  integrationCache = { time: Date.now(), value };
  return value;
}

function bootstrapPayload() {
  return {
    app: {
      name: 'Biblioteka',
      version: app.getVersion(),
      packaged: app.isPackaged,
      platform: process.platform
    },
    settings: currentSettings,
    resolvedTheme: resolvedTheme(),
    tracking: tracker.status(),
    focus: focusService.get(),
    provider: provider.status,
    integration: integrationCache?.value || null,
    paths: {
      dataDir,
      logs: path.join(dataDir, 'logs')
    },
    warnings: [
      ...(settingsStore?.warnings || []),
      ...(entryStore?.warnings || []),
      ...(scheduleStore?.warnings || [])
    ],
    shortcutRegistered,
    canBackground: canBackground(),
    revision
  };
}

function handleEntriesChange({ action = 'update', dayKeys = [] } = {}) {
  for (const key of dayKeys) pendingEntryDays.add(key);
  if (action === 'clear' || action === 'replace') pendingEntryDays.add('*');
  clearTimeout(entryBroadcastTimer);
  entryBroadcastTimer = setTimeout(() => {
    const days = [...pendingEntryDays];
    pendingEntryDays = new Set();
    revision += 1;
    broadcast({ type: 'entries', dayKeys: days, action, revision });
    scheduleTrayMenu();
  }, 300);
}

function handleScheduleChange({ action } = {}) {
  revision += 1;
  broadcast({ type: 'schedule', action, revision });
}

function handlePlanChange({ action } = {}) {
  revision += 1;
  broadcast({ type: 'plan', action, revision });
  scheduleTrayMenu();
}

function handleTrackerStatus(status) {
  broadcast({ type: 'tracking', tracking: status });
  scheduleTrayMenu();
}

function handleFocusChange(focus) {
  broadcast({ type: 'focus', focus, revision: ++revision });
  scheduleTrayMenu();
}

function registerIpc() {
  handle('app:renderer-ready', async () => {
    rendererReady = true;
    flushPendingEvents();
    return { ok: true };
  });

  handle('app:bootstrap', async () => {
    if (!integrationCache) await integrationStatus(true);
    return { ...bootstrapPayload(), projects: await entryStore.listProjects() };
  });

  handle('app:complete-onboarding', async (enabled) => {
    const previous = currentSettings;
    const next = await settingsStore.completeOnboarding(Boolean(enabled));
    await applySettings(previous, next);
    broadcast({ type: 'settings', settings: next, revision: ++revision });
    if (next.tracking.enabled) {
      tracker.tick().catch(() => {});
    }
    return next;
  });

  handle('settings:patch', async (payload) => {
    const patch = asObject(payload);
    const beforeIds = new Set(currentSettings.categories.map((category) => category.id));
    if (patch.startup && patch.startup.closeToTray === false && patch.startup.autostart === undefined) {
      patch.startup.autostart = false;
    }
    if (Array.isArray(patch.categories)) {
      let prospective = [];
      try {
        prospective = validateCategories(patch.categories);
      } catch {
        prospective = [];
      }
      const nextIds = new Set(prospective.map((category) => category.id));
      const removed = [...beforeIds].filter((id) => !nextIds.has(id));
      if (removed.length) {
        const entries = await entryStore.reassignCategory(removed, 'other');
        const events = await scheduleStore.reassignCategory(removed, 'other');
        if (entries.entries || events) {
          broadcastToast('info', 'Записи из удалённых категорий перенесены в «Другое».');
        }
      }
    }
    return updateSettings(patch);
  });

  handle('entries:list', async (payload) => {
    const { fromKey, toKey } = asRange(payload);
    return entryStore.list(fromKey, toKey);
  });

  handle('entries:add', async (payload) => {
    const entry = asObject(payload);
    const saved = await entryStore.add({ ...entry, source: 'manual' });
    entryStore.learnCategory(saved, saved.categoryId);
    return saved;
  });

  handle('entries:update', async (payload) => {
    const data = asObject(payload);
    const id = asString(data.id, 'идентификатор записи', 80);
    const patch = asObject(data.patch || {});
    delete patch.id;
    delete patch.createdAt;
    delete patch.updatedAt;
    delete patch.source;
    const before = await entryStore.getEntry(id, {
      dayKey: data.dayKey && isValidDayKey(data.dayKey) ? data.dayKey : null
    });
    const updated = await entryStore.update(id, patch, {
      dayKey: data.dayKey && isValidDayKey(data.dayKey) ? data.dayKey : null
    });
    if (before && before.categoryId !== updated.categoryId) {
      entryStore.learnCategory(before, updated.categoryId);
    }
    tracker.releaseEntry(id);
    return updated;
  });

  handle('plan:overview', async (payload) => {
    const range = asRange(asObject(payload));
    const [projects, goals, plans] = await Promise.all([
      entryStore.listProjects(),
      entryStore.listGoals(),
      entryStore.listPlans(startOfDayMs(range.fromKey), endOfDayMs(range.toKey))
    ]);
    return { projects, goals, plans };
  });

  handle('projects:list', async () => entryStore.listProjects());
  handle('projects:add', async (payload) => entryStore.addProject(asObject(payload)));
  handle('projects:update', async (payload) => {
    const data = asObject(payload);
    return entryStore.updateProject(asString(data.id, 'идентификатор проекта', 80), asObject(data.patch || {}));
  });
  handle('projects:remove', async (payload) => entryStore.removeProject(asString(asObject(payload).id, 'идентификатор проекта', 80)));

  handle('goals:list', async () => entryStore.listGoals());
  handle('goals:add', async (payload) => entryStore.addGoal(asObject(payload)));
  handle('goals:update', async (payload) => {
    const data = asObject(payload);
    return entryStore.updateGoal(asString(data.id, 'идентификатор цели', 80), asObject(data.patch || {}));
  });
  handle('goals:remove', async (payload) => entryStore.removeGoal(asString(asObject(payload).id, 'идентификатор цели', 80)));

  handle('plans:list', async (payload) => {
    const data = asObject(payload || {});
    if (data.fromKey && data.toKey) {
      const range = asRange(data);
      return entryStore.listPlans(startOfDayMs(range.fromKey), endOfDayMs(range.toKey));
    }
    return entryStore.listPlans();
  });
  handle('plans:add', async (payload) => entryStore.addPlan(asObject(payload)));
  handle('plans:update', async (payload) => {
    const data = asObject(payload);
    return entryStore.updatePlan(asString(data.id, 'идентификатор блока', 80), asObject(data.patch || {}));
  });
  handle('plans:remove', async (payload) => entryStore.removePlan(asString(asObject(payload).id, 'идентификатор блока', 80)));

  handle('entries:remove', async (payload) => {
    const data = asObject(payload);
    const id = asString(data.id, 'идентификатор записи', 80);
    const removed = await entryStore.remove(id, {
      dayKey: data.dayKey && isValidDayKey(data.dayKey) ? data.dayKey : null
    });
    tracker.releaseEntry(id);
    return removed;
  });

  handle('entries:restore', async (payload) => {
    const entry = asObject(payload);
    return entryStore.restore(entry);
  });

  handle('schedule:list', async () => scheduleStore.getEvents());

  handle('schedule:add', async (payload) => scheduleStore.add(asObject(payload)));

  handle('schedule:update', async (payload) => {
    const data = asObject(payload);
    const id = asString(data.id, 'идентификатор события', 80);
    const patch = asObject(data.patch || {});
    delete patch.id;
    delete patch.createdAt;
    delete patch.updatedAt;
    return scheduleStore.update(id, patch);
  });

  handle('schedule:remove', async (payload) => {
    const data = asObject(payload);
    const id = asString(data.id, 'идентификатор события', 80);
    return scheduleStore.remove(id);
  });

  handle('tracking:status', async () => tracker.status());

  handle('tracking:set-enabled', async (enabled) => {
    const next = await updateSettings({ tracking: { enabled: asBoolean(enabled, false) } });
    if (next.tracking.enabled) tracker.tick().catch(() => {});
    return tracker.status();
  });

  handle('tracking:manual-start', async (payload) => {
    const data = asObject(payload);
    return tracker.startManual({
      title: asString(data.title, 'название задачи', 160),
      categoryId: typeof data.categoryId === 'string' ? data.categoryId : 'other'
    });
  });

  handle('tracking:manual-stop', async () => tracker.stopManual());

  handle('tracking:sample-now', async () => {
    await tracker.tick();
    return tracker.status();
  });

  handle('tracking:test-window', async (payload) => {
    const data = payload && typeof payload === 'object' ? payload : {};
    const patterns = Array.isArray(data.patterns) ? data.patterns.map(String) : [];
    const matchMode = data.matchMode === 'regex' ? 'regex' : 'substring';
    const field = ['any', 'title', 'app', 'class'].includes(data.field) ? data.field : 'any';
    const title = typeof data.title === 'string' ? data.title.slice(0, 400) : '';
    const app = typeof data.app === 'string' ? data.app.slice(0, 120) : '';
    const className = typeof data.className === 'string' ? data.className.slice(0, 120) : '';
    if (!patterns.length) throw new Error('Укажите хотя бы один шаблон');
    const rule = {
      id: 'test',
      field,
      patterns,
      matchMode,
      categoryId: data.categoryId || 'other',
      enabled: true,
      builtin: false
    };
    const matched = matchesRule(rule, title, app, className);
    const categories = currentSettings.categories || [];
    const categoryId = matched ? rule.categoryId : inferCategory(categories, currentSettings.rules || [], { title, app, className });
    const category = categories.find((item) => item.id === categoryId) || null;
    return {
      matched,
      category: category ? { id: category.id, name: category.name, color: category.color } : null,
      fields: { title, app, className }
    };
  });

  handle('tracking:current-window', async () => {
    const sample = await provider.sample();
    if (!sample) return null;
    return {
      app: sample.app || '',
      title: sample.title || '',
      className: sample.className || ''
    };
  });

  handle('focus:get', async () => focusService.get());

  handle('focus:start', async (payload) => {
    const data = payload && typeof payload === 'object' ? payload : {};
    const minutes = Number(data.minutes);
    if (!Number.isFinite(minutes) || minutes < 0 || minutes > 480) throw new Error('Некорректная длительность фокуса');
    const title = typeof data.title === 'string' ? data.title.slice(0, 120) : 'Фокус';
    return focusService.start({ minutes, title, categoryId: data.categoryId || 'other' });
  });

  handle('focus:stop', async () => {
    const result = focusService.stop({ completed: false });
    return focusService.get();
  });

  handle('export:run', async (payload) => {
    const data = payload && typeof payload === 'object' ? payload : {};
    const format = typeof data.format === 'string' ? data.format : '';
    if (!FORMATS[format]) throw new Error('Неизвестный формат выгрузки');
    let range = { fromKey: toDayKey(), toKey: toDayKey() };
    if (format !== 'backup') {
      range = asRange(data);
    }
    const result = await exportService.run({
      format,
      fromKey: range.fromKey,
      toKey: range.toKey,
      scopeLabel: typeof data.scopeLabel === 'string' ? data.scopeLabel.slice(0, 120) : '',
      // eslint-disable-next-line no-useless-escape
      projectId: typeof data.projectId === 'string' && data.projectId.length <= 80 && data.projectId !== 'all' ? data.projectId : '',
      theme: data.theme === 'dark' ? 'dark' : 'light'
    });
    if (result?.path) allowedPaths.add(path.resolve(result.path));
    return result;
  });

  handle('export:backup', async () => {
    const result = await exportService.createBackup();
    if (result?.path) allowedPaths.add(path.resolve(result.path));
    return result;
  });

  handle('export:import-backup', async () => {
    const previous = currentSettings;
    const result = await exportService.importBackup();
    if (result?.needsRefresh) {
      tracker.reset();
      const next = settingsStore.get();
      await applySettings(previous, next);
      integrationCache = null;
      broadcast({ type: 'settings', settings: next, revision: ++revision });
      broadcast({ type: 'schedule', revision: ++revision });
      broadcast({ type: 'integration', status: await integrationStatus(true) });
      tracker.tick().catch(() => {});
    }
    return result;
  });

  handle('integration:status', async () => integrationStatus(true));

  handle('integration:set-autostart', async (enabled) => {
    const value = asBoolean(enabled, false);
    const result = await setAutostartSystem(value);
    if (result && result.ok === false) throw new Error(result.message || 'Не удалось изменить автозапуск');
    await updateSettings({
      startup: {
        autostart: value,
        ...(value ? { closeToTray: true } : {})
      }
    });
    integrationCache = null;
    return integrationStatus(true);
  });

  handle('integration:add-desktop-entry', async () => {
    const result = await gnome.installDesktopEntry(appInfo());
    if (!result.ok) throw new Error(result.message || 'Не удалось добавить приложение в меню');
    integrationCache = null;
    broadcast({ type: 'integration', status: await integrationStatus(true) });
    return result;
  });

  handle('integration:install-extension', async () => {
    const result = await gnome.installExtension();
    if (!result.ok) throw new Error(result.message || 'Не удалось установить расширение');
    await provider.configure(currentSettings);
    tracker.setProviderInfo(provider.status);
    integrationCache = null;
    broadcast({ type: 'integration', status: await integrationStatus(true) });
    broadcast({ type: 'tracking', tracking: tracker.status() });
    return result;
  });

  handle('data:open-folder', async () => {
    await ensureDir(dataDir);
    const error = await shell.openPath(dataDir);
    if (error) throw new Error(error);
    return { ok: true };
  });

  handle('data:clear-entries', async () => {
    const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
    const options = {
      type: 'warning',
      buttons: ['Удалить все записи', 'Отмена'],
      defaultId: 1,
      cancelId: 1,
      title: 'Очистить журнал',
      message: 'Удалить все записи?',
      detail: 'Расписание, настройки и категории останутся. Восстановить записи после удаления нельзя — заранее сделайте резервную копию.'
    };
    const result = parent ? await dialog.showMessageBox(parent, options) : await dialog.showMessageBox(options);
    if (result.response !== 0) return { canceled: true };
    tracker.reset();
    await entryStore.clearAll();
    revision += 1;
    broadcast({ type: 'entries', dayKeys: ['*'], action: 'clear', revision });
    tracker.tick().catch(() => {});
    return { ok: true };
  });

  handle('data:backup-now-automatic', async () => {
    const result = await runAutomaticBackup(true);
    if (!result) throw new Error('Не удалось создать автоматическую копию');
    allowedPaths.add(path.resolve(result.path));
    return result;
  });

  handle('update:check', async () => {
    if (!updateService) return { ok: false, message: 'Обновления недоступны' };
    await updateService.check();
    return updateService.get();
  });

  handle('update:download', async () => {
    if (!updateService) return { ok: false, message: 'Обновления недоступны' };
    await updateService.download();
    return updateService.get();
  });

  handle('update:install', async () => {
    if (!updateService) return { ok: false, message: 'Обновления недоступны' };
    await updateService.install();
    return { ok: true };
  });

  handle('update:status', async () => updateService?.get() || { ok: true });

  handle('system:reveal', async (target) => {
    const resolved = path.resolve(asString(target, 'путь', 4000));
    if (!allowedPaths.has(resolved) && !resolved.startsWith(`${dataDir}${path.sep}`)) {
      throw new Error('Путь недоступен');
    }
    shell.showItemInFolder(resolved);
    return { ok: true };
  });

  handle('system:open-path', async (target) => {
    const resolved = path.resolve(asString(target, 'путь', 4000));
    if (!allowedPaths.has(resolved) && !resolved.startsWith(`${dataDir}${path.sep}`)) {
      throw new Error('Путь недоступен');
    }
    const error = await shell.openPath(resolved);
    if (error) throw new Error(error);
    return { ok: true };
  });

  handle('window:minimize', async () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
    return { ok: true };
  });

  handle('window:hide', async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return { ok: true };
    if (currentSettings.startup.closeToTray && canBackground()) {
      mainWindow.hide();
      maybeShowTrayHint();
    } else {
      mainWindow.minimize();
    }
    return { ok: true };
  });

  handle('window:close', async () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
    return { ok: true };
  });

  handle('window:set-zoom', async (value) => {
    const zoom = Math.round(clampZoomFactor(Number(value) / 100) * 100);
    const next = await updateSettings({ ui: { zoom } });
    return { zoom: next.ui.zoom };
  });

  handle('app:quit', async () => {
    quitApp();
    return { ok: true };
  });

  handle('app:log-error', async (message) => {
    logger?.error('renderer:', String(message || '').slice(0, 4000));
    return { ok: true };
  });
}

function applyApplicationMenu() {
  if (process.platform === 'linux') {
    Menu.setApplicationMenu(null);
    return;
  }
  const template = [
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    {
      label: 'Файл',
      submenu: [
        { label: 'Новая запись', accelerator: 'CmdOrCtrl+N', click: () => sendCommand('new-entry') },
        { label: 'Настройки', accelerator: 'CmdOrCtrl+,', click: () => showWindow('#/settings') },
        { type: 'separator' },
        { role: 'quit', label: 'Выход' }
      ]
    },
    { role: 'editMenu', label: 'Правка' },
    { role: 'viewMenu', label: 'Вид' },
    { role: 'windowMenu', label: 'Окно' }
  ];
  try {
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  } catch (error) {
    console.warn('Не удалось установить меню', error);
  }
}

async function startServices() {
  ensureDir(dataDir);
  await ensureDir(path.join(dataDir, 'logs'));
  logger = createLogger(path.join(dataDir, 'logs', 'main.log'));
  logger.info('Запуск Biblioteka', {
    version: app.getVersion(),
    platform: process.platform,
    desktop: process.env.XDG_CURRENT_DESKTOP,
    session: process.env.XDG_SESSION_TYPE
  });

  settingsStore = new SettingsStore({ dir: dataDir, logger });
  let settings = await settingsStore.load();
  if (!settings.onboarding.done && settings.tracking.enabled) {
    settings = await settingsStore.patch({ tracking: { enabled: false } });
  }
  currentSettings = settings;
  nativeTheme.themeSource = settings.theme;

  entryStore = new SqliteEntryStore({
    dir: dataDir,
    logger,
    getCategories: () => currentSettings.categories,
    onChange: handleEntriesChange,
    onPlanChange: handlePlanChange
  });
  await entryStore.init();

  scheduleStore = new ScheduleStore({
    dir: dataDir,
    logger,
    getCategories: () => currentSettings.categories,
    onChange: handleScheduleChange
  });
  await scheduleStore.load();

  reminderService = new ReminderService({
    dir: dataDir,
    logger,
    getSettings: () => currentSettings,
    getEvents: () => scheduleStore.getEvents(),
    notify,
    routeForDate: (key) => `#/schedule/${key}`
  });
  await reminderService.load();

  atspiWatcher = new AtspiWatcher({
    sourcePath: path.join(SRC_DIR, 'main', 'helpers', 'atspi-active-window.js'),
    runtimePath: path.join(app.getPath('temp'), 'biblioteka-atspi-active-window.js'),
    logger,
    onActive: () => tracker?.requestTick()
  });
  provider = new WindowProvider({
    getSettings: () => currentSettings,
    logger,
    atspiWatcher
  });
  await provider.configure(settings);

  focusService = new FocusService({
    onChange: handleFocusChange,
    onComplete: (session) => {
      if (currentSettings.notifications.enabled && currentSettings.notifications.focus) {
        notify({
          title: 'Фокус завершён',
          body: `${session.title} · ${formatDuration(session.elapsedMs)} · переключений: ${session.switches}`,
          route: `#/day/${toDayKey()}`
        });
      }
      scheduleTrayMenu();
    }
  });

  tracker = new Tracker({
    store: entryStore,
    getSettings: () => currentSettings,
    getIdleSeconds: () => powerMonitor.getSystemIdleTime(),
    getWindow: async () => provider.sample(),
    getLearnedCategory: (sample) => entryStore.suggestCategory(sample),
    onStatus: handleTrackerStatus,
    onEntryCreated: () => focusService.countSwitch(),
    onNotice: ({ message }) => broadcastToast('warning', message),
    logger
  });
  tracker.setSettings(settings);
  tracker.setProviderInfo(provider.status);

  exportService = new ExportService({
    app,
    store: entryStore,
    scheduleStore,
    settingsStore,
    logger,
    getWindow: () => mainWindow,
    dataDir
  });

  updateService = new UpdateService({ app, logger });
  updateService.setBroadcast(broadcast);
  updateService.configure();

  registerIpc();
  await integrationStatus(true);
  registerShortcut(settings);
  createTray();
  await createWindow();
  if (!isSmoke) {
    if (settings.updates?.checkOnStart && !settings.updates?.autoInstall) {
      setTimeout(() => {
        updateService?.check().catch((error) => logger?.warn('Автопроверка обновлений', error));
      }, 4000);
    }
    try {
      await gnome.reconcileAutostart(currentSettings, appInfo());
    } catch (error) {
      logger?.warn('Не удалось согласовать автозапуск', error);
    }
  }

  app.setAboutPanelOptions({
    applicationName: 'Biblioteka',
    applicationVersion: app.getVersion(),
    copyright: 'Локальный дневник работы',
    credits: 'Electron · данные остаются на компьютере'
  });

  nativeTheme.on('updated', () => {
    broadcastTheme();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setBackgroundColor(backgroundColor());
    }
  });

  powerMonitor.on('lock-screen', () => {
    tracker?.handleResume().catch(() => {});
  });
  powerMonitor.on('suspend', () => {
    tracker?.handleResume().catch(() => {});
  });
  powerMonitor.on('resume', () => {
    tracker?.handleResume().then(() => tracker?.tick()).catch(() => {});
  });
  powerMonitor.on('unlock-screen', () => {
    tracker?.tick().catch(() => {});
  });

  intervals.push(setInterval(() => {
    tracker?.tick().catch((error) => logger?.warn('Тик трекера', error));
  }, 5000));
  intervals.push(setInterval(() => {
    focusService?.tick();
    reminderService?.tick().catch((error) => logger?.warn('Напоминания', error));
    updateTrayTooltip();
  }, 10_000));

  scheduleAutomaticBackups();

  tracker.tick().catch(() => {});
  logger.info('Biblioteka готова', { dataDir });
}

function automaticBackupIntervalMs(interval) {
  if (interval === 'daily') return 24 * 60 * 60_000;
  if (interval === 'monthly') return 30 * 24 * 60 * 60_000;
  return 7 * 24 * 60 * 60_000;
}

function automaticBackupNextRun(interval) {
  const now = Date.now();
  const ms = automaticBackupIntervalMs(interval);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  if (interval === 'daily') return startOfToday.getTime() + 24 * 60 * 60_000;
  if (interval === 'weekly') {
    const day = (new Date(now).getDay() + 6) % 7;
    const offset = day === 6 ? 0 : 6 - day;
    return startOfToday.getTime() + (offset + 1) * 24 * 60 * 60_000;
  }
  const month = new Date(now);
  month.setDate(1);
  month.setHours(0, 0, 0, 0);
  month.setMonth(month.getMonth() + 1);
  return month.getTime();
}

let automaticBackupTimer = null;

async function runAutomaticBackup(force = false) {
  if (!exportService || isSmoke) return null;
  const settings = settingsStore.get();
  const enabled = Boolean(settings.backups?.enabled);
  if (!enabled && !force) return null;
  const now = Date.now();
  if (!force) {
    const rangeMs = automaticBackupIntervalMs(settings.backups?.interval);
    const lastAt = await lastSeenBackupAt();
    const shouldRun = !lastAt || (now - lastAt) >= rangeMs;
    if (!shouldRun) return null;
  }
  try {
    const result = await exportService.createAutomaticBackup();
    await exportService.pruneAutomaticBackups(settings.backups?.retention || 7);
    const lastLog = path.join(dataDir, 'autobackup-last.json');
    await fs.writeFile(lastLog, JSON.stringify({ at: now, file: result.filename }, null, 2), { mode: 0o600 });
    logger?.info('Автоматическая копия создана', { file: result.filename });
    if (!force) broadcastToast('success', 'Автоматическая копия создана');
    return result;
  } catch (error) {
    logger?.warn('Не удалось создать автоматическую копию', error);
    return null;
  }
}

async function lastSeenBackupAt() {
  try {
    const raw = await fs.readFile(path.join(dataDir, 'autobackup-last.json'), 'utf8');
    const data = JSON.parse(raw);
    return Number(data.at) || 0;
  } catch {
    return 0;
  }
}

function scheduleAutomaticBackups() {
  clearTimeout(automaticBackupTimer);
  const tick = async () => {
    try {
      await runAutomaticBackup();
    } catch (error) {
      logger?.warn('Ошибка планировщика автоматических копий', error);
    }
    const intervalMs = automaticBackupIntervalMs(currentSettings?.backups?.interval || 'weekly');
    automaticBackupTimer = setTimeout(tick, Math.min(intervalMs, 24 * 60 * 60_000));
  };
  automaticBackupTimer = setTimeout(tick, 3 * 60_000);
}

function quitApp() {
  isQuitting = true;
  app.quit();
}

async function shutdown() {
  if (shutdownPromise) return shutdownPromise;
  shutdownPromise = (async () => {
    for (const interval of intervals) clearInterval(interval);
    intervals = [];
    if (tray) {
      try {
        tray.destroy();
      } catch {
        // ignore
      }
      tray = null;
    }
    try {
      globalShortcut.unregisterAll();
    } catch {
      // ignore
    }
    await saveWindowState().catch(() => {});
    try {
      await tracker?.shutdown();
    } catch (error) {
      logger?.warn('Ошибка остановки трекера', error);
    }
    try {
      provider?.dispose();
    } catch (error) {
      logger?.warn('Ошибка остановки источника окон', error);
    }
    try {
      await entryStore?.flush();
      entryStore?.close?.();
      await scheduleStore?.flush();
      await reminderService?.flush();
    } catch (error) {
      logger?.warn('Ошибка сохранения данных', error);
    }
    logger?.info('Завершение работы');
    await logger?.flush().catch(() => {});
  })();
  return Promise.race([
    shutdownPromise,
    new Promise((resolve) => setTimeout(resolve, 4000))
  ]);
}

const hasLock = isSmoke ? true : app.requestSingleInstanceLock();
if (!hasLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showWindow();
  });

  app.whenReady().then(async () => {
    try {
      applyApplicationMenu();
      protocol.handle(APP_PROTOCOL, async (request) => {
        try {
          const url = new URL(request.url);
          if (url.host !== APP_HOST) return new Response('Not found', { status: 404 });
          let pathname;
          try {
            pathname = decodeURIComponent(url.pathname);
          } catch {
            return new Response('Bad request', { status: 400 });
          }
          if (!pathname || pathname === '/') pathname = '/renderer/index.html';
          const target = path.resolve(SRC_DIR, `.${pathname}`);
          const allowed = target === RENDERER_DIR
            || target.startsWith(`${RENDERER_DIR}${path.sep}`)
            || target === SHARED_DIR
            || target.startsWith(`${SHARED_DIR}${path.sep}`);
          if (!allowed) {
            return new Response('Forbidden', { status: 403 });
          }
          const data = await fs.readFile(target);
          return new Response(data, {
            headers: {
              'Content-Type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream',
              'Cache-Control': 'no-cache',
              'X-Content-Type-Options': 'nosniff'
            }
          });
        } catch {
          return new Response('Not found', { status: 404 });
        }
      });
      await startServices();
    } catch (error) {
      logger?.error('Не удалось запустить приложение', error);
      dialog.showErrorBox('Biblioteka не запустилась', String(error?.stack || error?.message || error));
      app.quit();
    }
  });

  app.on('activate', () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      if (app.isReady() && currentSettings) {
        createWindow().catch((error) => logger?.error('Не удалось открыть окно', error));
      }
    } else {
      showWindow();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' || isQuitting) app.quit();
  });

  app.on('before-quit', (event) => {
    isQuitting = true;
    if (shutdownComplete) return;
    event.preventDefault();
    shutdown().finally(() => {
      shutdownComplete = true;
      app.quit();
    });
  });

  process.on('uncaughtException', (error) => {
    logger?.error('Необработанная ошибка', error);
  });
  process.on('unhandledRejection', (reason) => {
    logger?.error('Необработанный промис', reason);
  });
}

