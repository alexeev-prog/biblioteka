import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { GNOME_EXTENSION_DIR, iconPath } from './paths.js';
import { ensureDir, fileExists, removeFile } from './fs-utils.js';
import { findExecutable, parseGVariantTuple } from './window-provider.js';

const execFileAsync = promisify(execFile);

export const EXTENSION_UUID = 'biblioteka@local';
export const EXTENSION_BUS = 'org.biblioteka.ActiveWindow';
export const EXTENSION_PATH = '/org/biblioteka/ActiveWindow';

const HOME = os.homedir();
const CONFIG_HOME = process.env.XDG_CONFIG_HOME || path.join(HOME, '.config');
const DATA_HOME = process.env.XDG_DATA_HOME || path.join(HOME, '.local', 'share');
const AUTOSTART_FILE = path.join(CONFIG_HOME, 'autostart', 'biblioteka.desktop');
const DESKTOP_FILE = path.join(DATA_HOME, 'applications', 'biblioteka.desktop');
const EXTENSION_DIR = path.join(DATA_HOME, 'gnome-shell', 'extensions', EXTENSION_UUID);
const HICOLOR_ICON = path.join(DATA_HOME, 'icons', 'hicolor', '256x256', 'apps', 'biblioteka.png');

let shellVersionCache = null;
let extensionCache = null;

function quoteExec(value) {
  const escaped = String(value)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/`/g, '\\`')
    .replace(/\$/g, '\\$')
    .replace(/%/g, '%%');
  return `"${escaped}"`;
}

export function buildExecCommand({ isPackaged, execPath, appPath, appImage, hidden = false }) {
  const command = appImage || execPath;
  const args = [];
  if (!isPackaged) args.push(appPath);
  if (hidden) args.push('--hidden');
  return [quoteExec(command), ...args.map(quoteExec)].join(' ');
}

function desktopFile({ exec, hidden }) {
  const lines = [
    '[Desktop Entry]',
    'Type=Application',
    'Version=1.0',
    'Name=Biblioteka',
    'GenericName=Дневник работы',
    'Comment=Лента дня, статистика, расписание и выгрузки',
    'Exec=' + exec,
    'Icon=biblioteka',
    'Terminal=false',
    'Categories=Utility;Office;',
    'Keywords=time;tracker;journal;work;stats;статистика;расписание;дневник;',
    'StartupNotify=false',
    'StartupWMClass=Biblioteka',
    'X-GNOME-UsesNotifications=true'
  ];
  if (hidden) {
    lines.push('X-GNOME-Autostart-enabled=true');
    lines.push('X-GNOME-Autostart-Delay=4');
    lines.push('NoDisplay=true');
  }
  return `${lines.join('\n')}\n`;
}

async function execSafe(command, args, timeout = 4000) {
  const executable = findExecutable(command) || command;
  try {
    const { stdout, stderr } = await execFileAsync(executable, args, {
      timeout,
      maxBuffer: 2 * 1024 * 1024,
      encoding: 'utf8'
    });
    return { ok: true, stdout, stderr };
  } catch (error) {
    return {
      ok: false,
      stdout: error.stdout || '',
      stderr: error.stderr || '',
      error: error.message
    };
  }
}

export function isGnomeSession(env = process.env) {
  const desktop = String(env.XDG_CURRENT_DESKTOP || '').toLowerCase();
  return desktop.includes('gnome') || desktop.includes('ubuntu');
}

export function getSessionInfo() {
  return {
    platform: process.platform,
    desktop: process.env.XDG_CURRENT_DESKTOP || '',
    sessionType: process.env.XDG_SESSION_TYPE || '',
    isLinux: process.platform === 'linux',
    isGnome: process.platform === 'linux' && isGnomeSession(),
    isWayland: String(process.env.XDG_SESSION_TYPE || '').toLowerCase() === 'wayland'
  };
}

export async function getShellVersion() {
  if (shellVersionCache) return shellVersionCache;
  const result = await execSafe('gnome-shell', ['--version'], 3000);
  if (result.ok) {
    const match = /GNOME Shell\s+([\d.]+)/i.exec(result.stdout);
    shellVersionCache = match ? match[1] : result.stdout.trim();
  } else {
    shellVersionCache = '';
  }
  return shellVersionCache;
}

export async function getExtensionStatus(force = false) {
  if (!force && extensionCache && Date.now() - extensionCache.time < 2500) {
    return extensionCache.value;
  }
  const installed = await fileExists(path.join(EXTENSION_DIR, 'extension.js'));
  let active = false;
  if (installed && findExecutable('gdbus')) {
    const result = await execSafe('gdbus', [
      'call', '--session',
      '--dest', EXTENSION_BUS,
      '--object-path', EXTENSION_PATH,
      '--method', `${EXTENSION_BUS}.Get`
    ], 1200);
    if (result.ok) {
      active = Boolean(parseGVariantTuple(result.stdout));
    }
  }
  const shellVersion = await getShellVersion();
  let detail;
  if (active) detail = 'Расширение активно и передаёт название активного окна.';
  else if (installed) detail = 'Расширение установлено, но ещё не загружено. Выйдите из системы и войдите снова — после этого заголовки всех приложений будут доступны.';
  else detail = 'Расширение не установлено. Без него GNOME Wayland не отдаёт заголовки окон.';
  const value = {
    installed,
    active,
    shellVersion,
    uuid: EXTENSION_UUID,
    path: EXTENSION_DIR,
    detail,
    gnome: isGnomeSession()
  };
  extensionCache = { time: Date.now(), value };
  return value;
}

export async function installExtension() {
  if (process.platform !== 'linux') {
    return { ok: false, message: 'Расширение доступно только для Linux.' };
  }
  const files = ['metadata.json', 'extension.js'];
  for (const file of files) {
    const source = path.join(GNOME_EXTENSION_DIR, file);
    if (!(await fileExists(source))) {
      return { ok: false, message: `Не найден файл расширения ${file}.` };
    }
  }
  await ensureDir(EXTENSION_DIR);
  for (const file of files) {
    await fs.copyFile(path.join(GNOME_EXTENSION_DIR, file), path.join(EXTENSION_DIR, file));
  }
  let enabled = false;
  let settingsUpdated = false;
  let enableError = '';
  if (findExecutable('gnome-extensions')) {
    const result = await execSafe('gnome-extensions', ['enable', EXTENSION_UUID], 5000);
    enabled = result.ok;
    if (!result.ok) enableError = (result.stderr || result.stdout || result.error || '').trim();
  } else {
    enableError = 'Команда gnome-extensions не найдена.';
  }
  if (findExecutable('gsettings')) {
    const current = await execSafe('gsettings', ['get', 'org.gnome.shell', 'enabled-extensions'], 3000);
    if (current.ok) {
      const raw = String(current.stdout || '').trim();
      const values = [...raw.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((match) => match[1]);
      if (values.includes(EXTENSION_UUID)) {
        settingsUpdated = true;
      } else {
        values.push(EXTENSION_UUID);
        const serialized = `[${values.map((value) => `'${value.replace(/'/g, "\\'")}'`).join(', ')}]`;
        const updated = await execSafe('gsettings', ['set', 'org.gnome.shell', 'enabled-extensions', serialized], 4000);
        settingsUpdated = updated.ok;
        if (!updated.ok && !enableError) enableError = (updated.stderr || updated.stdout || updated.error || '').trim();
      }
    }
  }
  await new Promise((resolve) => setTimeout(resolve, 800));
  extensionCache = null;
  const status = await getExtensionStatus(true);
  return {
    ok: true,
    installed: true,
    enabled: enabled || settingsUpdated,
    active: status.active,
    needsRelogin: !status.active,
    message: status.active
      ? 'Расширение установлено и активно.'
      : 'Расширение установлено и включено. Чтобы GNOME загрузил его, выйдите из системы и войдите снова.',
    enableError,
    path: EXTENSION_DIR
  };
}

export async function getAutostartStatus() {
  return {
    enabled: await fileExists(AUTOSTART_FILE),
    path: AUTOSTART_FILE
  };
}

export async function setAutostart(enabled, appInfo) {
  if (process.platform !== 'linux') {
    return { ok: false, unsupported: true, message: 'Автозапуск настраивается средствами системы.' };
  }
  if (!enabled) {
    await removeFile(AUTOSTART_FILE);
    return { ok: true, enabled: false, path: AUTOSTART_FILE };
  }
  const exec = buildExecCommand({ ...appInfo, hidden: true });
  await ensureDir(path.dirname(AUTOSTART_FILE));
  await fs.writeFile(AUTOSTART_FILE, desktopFile({ exec, hidden: true }), { mode: 0o644 });
  return { ok: true, enabled: true, path: AUTOSTART_FILE };
}

export async function getDesktopEntryStatus() {
  return {
    installed: await fileExists(DESKTOP_FILE),
    path: DESKTOP_FILE
  };
}

export async function installDesktopEntry(appInfo) {
  if (process.platform !== 'linux') {
    return { ok: false, unsupported: true, message: 'Пункт меню доступен только в Linux.' };
  }
  const exec = buildExecCommand({ ...appInfo, hidden: false });
  await ensureDir(path.dirname(DESKTOP_FILE));
  await fs.writeFile(DESKTOP_FILE, desktopFile({ exec, hidden: false }), { mode: 0o644 });
  try {
    const sourceIcon = iconPath(256);
    await ensureDir(path.dirname(HICOLOR_ICON));
    await fs.copyFile(sourceIcon, HICOLOR_ICON);
  } catch {
    // The desktop entry still works with the theme icon name.
  }
  if (findExecutable('update-desktop-database')) {
    await execSafe('update-desktop-database', [path.dirname(DESKTOP_FILE)], 3000);
  }
  return { ok: true, path: DESKTOP_FILE, icon: HICOLOR_ICON };
}

export async function reconcileAutostart(settings, appInfo) {
  if (process.platform !== 'linux') return null;
  const desired = Boolean(settings.startup?.autostart);
  const current = await getAutostartStatus();
  if (desired && !current.enabled) {
    return setAutostart(true, appInfo);
  }
  if (!desired && current.enabled) {
    return setAutostart(false, appInfo);
  }
  if (desired) {
    const exec = buildExecCommand({ ...appInfo, hidden: true });
    const file = desktopFile({ exec, hidden: true });
    try {
      const existing = await fs.readFile(AUTOSTART_FILE, 'utf8');
      if (existing !== file) {
        await fs.writeFile(AUTOSTART_FILE, file, { mode: 0o644 });
      }
    } catch {
      return setAutostart(true, appInfo);
    }
  }
  return null;
}

export async function getIntegrationStatus(appInfo) {
  const session = getSessionInfo();
  const [autostart, desktopEntry, extension] = await Promise.all([
    getAutostartStatus(),
    getDesktopEntryStatus(),
    session.isLinux ? getExtensionStatus() : Promise.resolve(null)
  ]);
  return {
    session,
    autostart,
    desktopEntry,
    extension,
    paths: {
      autostart: AUTOSTART_FILE,
      desktopEntry: DESKTOP_FILE,
      extension: EXTENSION_DIR
    }
  };
}
