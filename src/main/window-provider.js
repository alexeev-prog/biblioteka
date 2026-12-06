import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const LABELS = {
  gnome: 'GNOME Shell',
  x11: 'X11',
  sway: 'Sway',
  hyprland: 'Hyprland',
  kdotool: 'KDE Wayland',
  atspi: 'AT-SPI (GNOME)',
  macos: 'macOS',
  windows: 'Windows',
  none: 'Недоступно'
};

export function findExecutable(command, envPath = process.env.PATH || '') {
  if (!command) return null;
  if (command.includes('/') || command.includes('\\')) {
    try {
      fs.accessSync(command, fs.constants.X_OK);
      return command;
    } catch {
      return null;
    }
  }
  const extensions = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const dir of envPath.split(path.delimiter)) {
    if (!dir) continue;
    for (const extension of extensions) {
      const candidate = path.join(dir, `${command}${extension}`);
      try {
        fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      } catch {
        continue;
      }
    }
  }
  return null;
}

function decodeEscapes(value) {
  return String(value ?? '')
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\(["'\\])/g, '$1')
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\r/g, '\r');
}

export function parseGVariantTuple(text) {
  const match = /^\(\s*'((?:\\.|[^'])*)'\s*,\s*'((?:\\.|[^'])*)'\s*,\s*'((?:\\.|[^'])*)'\s*\)\s*$/.exec(String(text || '').trim());
  if (!match) {
    const old = /^\(\s*'((?:\\.|[^'])*)'\s*,\s*'((?:\\.|[^'])*)'\s*\)\s*$/.exec(String(text || '').trim());
    if (!old) return null;
    return { app: decodeEscapes(old[1]), title: decodeEscapes(old[2]), className: '' };
  }
  return {
    app: decodeEscapes(match[1]),
    title: decodeEscapes(match[2]),
    className: decodeEscapes(match[3])
  };
}

export function parseXprop(output) {
  const text = String(output || '');
  const nameMatch = /_NET_WM_NAME(?:\s*\([^)]*\))?\s*=\s*"((?:\\.|[^"])*)"/.exec(text)
    || /WM_NAME(?:\s*\([^)]*\))?\s*=\s*"((?:\\.|[^"])*)"/.exec(text);
  const classMatch = /WM_CLASS(?:\s*\([^)]*\))?\s*=\s*"((?:\\.|[^"])*)"\s*,\s*"((?:\\.|[^"])*)"/.exec(text);
  const title = decodeEscapes(nameMatch?.[1] || '');
  const instance = decodeEscapes(classMatch?.[1] || '');
  const wmClass = decodeEscapes(classMatch?.[2] || '');
  // App отдаёт имя приложения/исполняемое имя; className — класс окна (например gjs, firefox).
  const app = instance || wmClass;
  if (!title && !app && !wmClass) return null;
  return { app, title, className: wmClass };
}

export function parseSwayTree(json) {
  let tree;
  try {
    tree = typeof json === 'string' ? JSON.parse(json) : json;
  } catch {
    return null;
  }
  const queue = [tree];
  let guard = 0;
  while (queue.length && guard < 20000) {
    guard += 1;
    const node = queue.shift();
    if (!node || typeof node !== 'object') continue;
    if (node.focused) {
      const app = node.app_id || node.window_properties?.class || node.window_properties?.instance || '';
      const className = node.window_properties?.class || node.app_id || '';
      const title = node.name || '';
      if (!app && !title && !className) return null;
      return { app, title, className };
    }
    if (Array.isArray(node.nodes)) queue.push(...node.nodes);
    if (Array.isArray(node.floating_nodes)) queue.push(...node.floating_nodes);
  }
  return null;
}

export function parseHyprland(json) {
  let data;
  try {
    data = typeof json === 'string' ? JSON.parse(json) : json;
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const app = data.class || data.initialClass || '';
  const className = data.class || data.initialClass || '';
  const title = data.title || '';
  if (!app && !title && !className) return null;
  return { app, title, className };
}

export function parseWindowsOutput(output) {
  const text = String(output || '').replace(/\r/g, '').trim();
  if (!text) return null;
  const line = text.split('\n').find((item) => item.includes('\t')) || text.split('\n')[0];
  const [appPart, ...titleParts] = line.split('\t');
  const app = String(appPart || '').trim();
  const title = titleParts.join('\t').trim();
  if (!app && !title) return null;
  return { app, title };
}

export function parseAppleScript(output) {
  const text = String(output || '').replace(/\r/g, '');
  const [app = '', ...rest] = text.split('\n');
  const title = rest.join(' ').trim();
  if (!app.trim() && !title) return null;
  return { app: app.trim(), title };
}

function isSelfWindow(sample) {
  if (!sample) return false;
  const app = String(sample.app || '').toLowerCase();
  const title = String(sample.title || '').toLowerCase();
  if (app.includes('biblioteka') || app === 'io.github.biblioteka') return true;
  if ((app.includes('electron') || app.includes('biblioteka')) && title.includes('biblioteka')) return true;
  return false;
}

function cleanSample(sample) {
  if (!sample) return null;
  const app = String(sample.app || '').slice(0, 120).trim();
  const title = String(sample.title || '').slice(0, 400).trim();
  const className = String(sample.className || '').slice(0, 120).trim();
  if (!app && !title && !className) return null;
  if (isSelfWindow({ app, title })) return null;
  return { app, title, className };
}

export class WindowProvider {
  constructor({ getSettings, logger, platform = process.platform, env = process.env, atspiWatcher = null }) {
    this.getSettings = getSettings;
    this.atspiWatcher = atspiWatcher;
    this.logger = logger;
    this.platform = platform;
    this.env = env;
    this.status = {
      id: 'none',
      label: LABELS.none,
      available: false,
      requested: 'auto',
      detail: 'Определение активного окна ещё не запускалось.',
      sessionType: env.XDG_SESSION_TYPE || '',
      desktop: env.XDG_CURRENT_DESKTOP || '',
      titles: 'none',
      lastError: null
    };
    this.lastErrorLogged = 0;
    this.self = this;
  }

  async configure(settings) {
    this.getSettings = () => settings;
    await this.detect();
    return this.status;
  }

  async detect() {
    if (this.atspiWatcher) this.atspiWatcher.stop();
    const settings = this.getSettings();
    const requested = settings.tracking.provider || 'auto';
    const candidates = this._candidates(requested);
    let failedReason = '';
    for (const candidate of candidates) {
      try {
        const result = await this._tryProvider(candidate);
        if (result && result.available) {
          this.status = {
            ...this.status,
            ...result,
            requested,
            available: true,
            lastError: null
          };
          this.logger?.info(`Источник активного окна: ${this.status.id} (${this.status.label})`);
          return this.status;
        }
        failedReason = result?.detail || failedReason;
      } catch (error) {
        failedReason = error.message;
        this.logger?.warn(`Провайдер ${candidate} недоступен`, error);
      }
    }
    this.status = {
      ...this.status,
      id: 'none',
      label: LABELS.none,
      available: false,
      requested,
      titles: 'none',
      detail: failedReason || this._fallbackDetail(requested),
      lastError: null
    };
    return this.status;
  }

  _candidates(requested) {
    if (requested === 'off') return [];
    if (requested !== 'auto') return [requested];
    if (this.platform === 'darwin') return ['macos'];
    if (this.platform === 'win32') return ['windows'];
    const sessionType = String(this.env.XDG_SESSION_TYPE || '').toLowerCase();
    const wayland = sessionType === 'wayland' || Boolean(this.env.WAYLAND_DISPLAY);
    const desktop = String(this.env.XDG_CURRENT_DESKTOP || '').toLowerCase();
    const list = [];
    if (desktop.includes('gnome') || findExecutable('gnome-shell', this.env.PATH || '')) list.push('gnome');
    if (this.platform === 'linux' && findExecutable('gjs', this.env.PATH || '')) list.push('atspi');
    if (wayland && this.env.SWAYSOCK) list.push('sway');
    if (wayland && (this.env.HYPRLAND_INSTANCE_SIGNATURE || desktop.includes('hyprland'))) list.push('hyprland');
    if (wayland && (desktop.includes('kde') || desktop.includes('plasma'))) list.push('kdotool');
    if (!wayland && (this.env.DISPLAY || this.platform === 'linux')) list.push('x11');
    return [...new Set(list)];
  }

  async _tryProvider(id) {
    if (id === 'gnome') {
      if (!findExecutable('gdbus', this.env.PATH || '')) {
        return { available: false, detail: 'gdbus не найден. Установите пакет glib2.' };
      }
      if (!(await this._gnomeResponds())) {
        return {
          available: false,
          detail: 'Расширение GNOME не отвечает. Установите его в настройках Biblioteka и войдите в систему заново.'
        };
      }
      return {
        available: true,
        id,
        label: LABELS.gnome,
        titles: 'full',
        detail: 'GNOME Shell передаёт название активного окна через локальное D-Bus.'
      };
    }
    if (id === 'atspi') {
      if (this.platform !== 'linux') return { available: false, detail: 'AT-SPI доступен только в Linux.' };
      if (!this.atspiWatcher) return { available: false, detail: 'AT-SPI-наблюдатель не настроен.' };
      if (!findExecutable('gjs', this.env.PATH || '')) {
        return { available: false, detail: 'gjs не найден. Установите пакет gjs.' };
      }
      try {
        await this.atspiWatcher.start();
      } catch (error) {
        return { available: false, detail: error.message || 'AT-SPI не запустился.' };
      }
      return {
        available: true,
        id,
        label: LABELS.atspi,
        titles: 'full',
        detail: 'AT-SPI слушает переключения окон. Первое название появится после смены активного окна.'
      };
    }
    if (id === 'x11') {
      if (this.env.XDG_SESSION_TYPE === 'wayland' && this.env.WAYLAND_DISPLAY) {
        return { available: false, detail: 'X11-провайдер недоступен в сеансе Wayland.' };
      }
      if (!this.env.DISPLAY) return { available: false, detail: 'Переменная DISPLAY не задана.' };
      if (!findExecutable('xprop', this.env.PATH || '')) return { available: false, detail: 'Утилита xprop не найдена.' };
      await this._sampleX11();
      return {
        available: true,
        id,
        label: LABELS.x11,
        titles: 'full',
        detail: 'Активное окно читается через xprop.'
      };
    }
    if (id === 'sway') {
      if (!findExecutable('swaymsg', this.env.PATH || '')) return { available: false, detail: 'swaymsg не найден.' };
      const sample = await this._sampleSway();
      if (!sample) return { available: false, detail: 'Sway не вернул активное окно.' };
      return { available: true, id, label: LABELS.sway, titles: 'full', detail: 'Активное окно читается из Sway IPC.' };
    }
    if (id === 'hyprland') {
      if (!findExecutable('hyprctl', this.env.PATH || '')) return { available: false, detail: 'hyprctl не найден.' };
      const sample = await this._sampleHyprland();
      if (!sample) return { available: false, detail: 'Hyprland не вернул активное окно.' };
      return { available: true, id, label: LABELS.hyprland, titles: 'full', detail: 'Активное окно читается из Hyprland IPC.' };
    }
    if (id === 'kdotool') {
      if (!findExecutable('kdotool', this.env.PATH || '')) return { available: false, detail: 'kdotool не найден.' };
      const sample = await this._sampleKdotool();
      if (!sample) return { available: false, detail: 'kdotool не вернул активное окно.' };
      return { available: true, id, label: LABELS.kdotool, titles: 'full', detail: 'Активное окно читается через kdotool (KDE Wayland).' };
    }
    if (id === 'windows') {
      if (this.platform !== 'win32') return { available: false, detail: 'Провайдер Windows доступен только в Windows.' };
      const shell = findExecutable('powershell', this.env.PATH || '') || findExecutable('pwsh', this.env.PATH || '');
      if (!shell) return { available: false, detail: 'Не найден PowerShell.' };
      const sample = await this._sampleWindows();
      if (!sample) {
        return { available: false, detail: 'PowerShell не вернул активное окно.' };
      }
      return {
        available: true,
        id,
        label: LABELS.windows,
        titles: 'full',
        detail: 'Активное окно читается через PowerShell и Win32 API.'
      };
    }
    if (id === 'macos') {
      if (this.platform !== 'darwin') return { available: false, detail: 'Провайдер macOS недоступен.' };
      const sample = await this._sampleMacos();
      if (!sample) {
        return {
          available: false,
          detail: 'System Events не отдаёт активное окно. Разрешите Biblioteka управление компьютером в настройках macOS.'
        };
      }
      return {
        available: true,
        id,
        label: LABELS.macos,
        titles: 'full',
        detail: 'Активное окно читается через System Events. Может потребоваться разрешение «Универсальный доступ».'
      };
    }
    return { available: false, detail: 'Источник окон не поддерживается.' };
  }

  _fallbackDetail(requested) {
    if (requested === 'off') return 'Определение активных окон отключено. Учитывается только активное время.';
    if (this.platform === 'win32') {
      return 'Windows-провайдер не смог прочитать активное окно. Проверьте PowerShell.';
    }
    if (this.env.XDG_SESSION_TYPE === 'wayland' && String(this.env.XDG_CURRENT_DESKTOP || '').toLowerCase().includes('gnome')) {
      return 'GNOME Wayland не отдаёт заголовки окон без расширения. Установите расширение Biblioteka в настройках.';
    }
    return 'Заголовки окон недоступны. Ведётся учёт активного времени и ручных задач.';
  }

  async _run(command, args, options = {}) {
    const executable = findExecutable(command, this.env.PATH || '') || command;
    const { stdout } = await execFileAsync(executable, args, {
      timeout: options.timeout || 1500,
      maxBuffer: 4 * 1024 * 1024,
      env: this.env,
      windowsHide: true,
      encoding: 'utf8'
    });
    return stdout;
  }

  async _gnomeResponds() {
    try {
      await this._run('gdbus', [
        'call', '--session',
        '--dest', 'org.biblioteka.ActiveWindow',
        '--object-path', '/org/biblioteka/ActiveWindow',
        '--method', 'org.biblioteka.ActiveWindow.Get'
      ], { timeout: 1400 });
      return true;
    } catch {
      return false;
    }
  }

  async _sampleGnome(throwOnError = false) {
    try {
      const output = await this._run('gdbus', [
        'call', '--session',
        '--dest', 'org.biblioteka.ActiveWindow',
        '--object-path', '/org/biblioteka/ActiveWindow',
        '--method', 'org.biblioteka.ActiveWindow.Get'
      ], { timeout: 1400 });
      return cleanSample(parseGVariantTuple(output));
    } catch (error) {
      if (throwOnError) return null;
      this.lastErrorLogged += 1;
      return null;
    }
  }

  async _sampleX11() {
    const active = await this._run('xprop', ['-root', '-notype', '_NET_ACTIVE_WINDOW']);
    const match = /(0x[0-9a-fA-F]+)/.exec(active);
    if (!match || match[1] === '0x0') return null;
    const output = await this._run('xprop', [
      '-id', match[1], '-notype', '_NET_WM_NAME', 'WM_NAME', 'WM_CLASS'
    ]);
    return cleanSample(parseXprop(output));
  }

  async _sampleSway() {
    const output = await this._run('swaymsg', ['-t', 'get_tree', '-r']);
    return cleanSample(parseSwayTree(output));
  }

  async _sampleHyprland() {
    const output = await this._run('hyprctl', ['activewindow', '-j']);
    return cleanSample(parseHyprland(output));
  }

  async _sampleKdotool() {
    const title = await this._run('kdotool', ['getactivewindow', 'getwindowname'], { timeout: 1200 });
    let app = '';
    try {
      app = await this._run('kdotool', ['getactivewindow', 'getwindowclassname'], { timeout: 1200 });
    } catch {
      app = '';
    }
    return cleanSample({ app: app.trim(), title: title.trim() });
  }

  async _sampleWindows() {
    const shell = findExecutable('powershell', this.env.PATH || '') || findExecutable('pwsh', this.env.PATH || '');
    if (!shell) return null;
    const script = `Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class BibliotekaWin32 {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
}
"@
$h = [BibliotekaWin32]::GetForegroundWindow()
if ($h -eq [IntPtr]::Zero) { exit 0 }
$sb = New-Object System.Text.StringBuilder 2048
[void][BibliotekaWin32]::GetWindowText($h, $sb, $sb.Capacity)
$processId = 0
[void][BibliotekaWin32]::GetWindowThreadProcessId($h, [ref]$processId)
$p = Get-Process -Id $processId -ErrorAction SilentlyContinue
$app = if ($p) { $p.ProcessName } else { '' }
Write-Output ($app + "\`t" + $sb.ToString())`;
    try {
      const output = await this._run(shell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { timeout: 2500 });
      return cleanSample(parseWindowsOutput(output));
    } catch (error) {
      this.logger?.warn('PowerShell не смог прочитать активное окно', error.message);
      return null;
    }
  }

  async _sampleMacos() {
    const script = [
      'tell application "System Events"',
      'set frontApp to first application process whose frontmost is true',
      'set appName to name of frontApp',
      'try',
      'set winTitle to name of front window of frontApp',
      'on error',
      'set winTitle to ""',
      'end try',
      'return appName & linefeed & winTitle',
      'end tell'
    ].join('\n');
    try {
      const output = await this._run('osascript', ['-e', script], { timeout: 2000 });
      return cleanSample(parseAppleScript(output));
    } catch (error) {
      return null;
    }
  }

  async sample() {
    const id = this.status.id;
    if (!this.status.available || id === 'none') return null;
    try {
      let sample = null;
      if (id === 'gnome') sample = await this._sampleGnome();
      else if (id === 'x11') sample = await this._sampleX11();
      else if (id === 'sway') sample = await this._sampleSway();
      else if (id === 'hyprland') sample = await this._sampleHyprland();
      else if (id === 'kdotool') sample = await this._sampleKdotool();
      else if (id === 'windows') sample = await this._sampleWindows();
      else if (id === 'macos') sample = await this._sampleMacos();
      else if (id === 'atspi') sample = this.atspiWatcher?.sample() || null;
      if (!sample) return null;
      return cleanSample(sample);
    } catch (error) {
      const now = Date.now();
      if (now - this.lastErrorLogged > 60_000) {
        this.lastErrorLogged = now;
        this.logger?.warn(`Ошибка чтения активного окна (${id})`, error.message);
      }
      return null;
    }
  }

  dispose() {
    this.atspiWatcher?.stop();
  }
}
