import fs from 'node:fs/promises';
import path from 'node:path';
import { BrowserWindow, dialog } from 'electron';
import { SCHEMA_VERSION } from '../shared/constants.js';
import {
  formatDateNumeric,
  isValidDayKey,
  toDayKey
} from '../shared/date.js';
import {
  buildCsv,
  buildHtmlReport,
  buildIcs,
  buildMarkdownReport,
  buildReportContext,
  normalizeProjectFilter
} from '../shared/report.js';
import { readJsonFile } from './fs-utils.js';

const FORMATS = {
  csv: { ext: 'csv', label: 'CSV', filter: 'CSV-таблица' },
  'report-md': { ext: 'md', label: 'Markdown', filter: 'Markdown' },
  'report-html': { ext: 'html', label: 'HTML-отчёт', filter: 'HTML' },
  'report-pdf': { ext: 'pdf', label: 'PDF-отчёт', filter: 'PDF' },
  backup: { ext: 'json', label: 'Резервная копия', filter: 'JSON' },
  ics: { ext: 'ics', label: 'Календарь', filter: 'iCalendar' }
};

function safeName(value) {
  return String(value || '').replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/-+/g, '-').slice(0, 120);
}

function rangeFilename(fromKey, toKey, ext) {
  const end = fromKey === toKey ? fromKey : `${fromKey}_${toKey}`;
  return `biblioteka-${end}.${ext}`;
}

export class ExportService {
  constructor({ app, store, scheduleStore, settingsStore, logger, getWindow, dataDir }) {
    this.app = app;
    this.store = store;
    this.scheduleStore = scheduleStore;
    this.settingsStore = settingsStore;
    this.logger = logger;
    this.getWindow = getWindow || (() => null);
    this.dataDir = dataDir;
  }

  _parent() {
    const win = this.getWindow();
    return win && !win.isDestroyed() ? win : null;
  }

  async _defaultDir() {
    try {
      const documents = this.app.getPath('documents');
      await fs.access(documents);
      return documents;
    } catch {
      return this.app.getPath('home');
    }
  }

  async _askSavePath(filename, ext, title) {
    const defaultPath = path.join(await this._defaultDir(), filename);
    const options = {
      title,
      defaultPath,
      filters: [{ name: FORMATS[ext === 'json' ? 'backup' : Object.keys(FORMATS).find((key) => FORMATS[key].ext === ext)]?.filter || ext.toUpperCase(), extensions: [ext] }]
    };
    const parent = this._parent();
    const result = parent
      ? await dialog.showSaveDialog(parent, options)
      : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return null;
    let target = result.filePath;
    if (!target.toLowerCase().endsWith(`.${ext}`)) target += `.${ext}`;
    return target;
  }

  _validateRange(fromKey, toKey) {
    if (!isValidDayKey(fromKey) || !isValidDayKey(toKey)) throw new Error('Некорректный диапазон дат');
    if (fromKey > toKey) throw new Error('Начало периода позже окончания');
    const days = Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / 86_400_000) + 1;
    if (days > 3700) throw new Error('Слишком большой период для выгрузки');
    return days;
  }

  async run({ format = 'report-md', fromKey, toKey, scopeLabel = '', projectId = '', theme = 'light' } = {}) {
    if (!FORMATS[format]) throw new Error('Неизвестный формат выгрузки');
    if (format === 'backup') return this.createBackup();
    // "all" (or an empty value) means "no project filter" — never compare entries against it.
    const projectFilter = normalizeProjectFilter(projectId);
    this._validateRange(fromKey, toKey);
    const settings = this.settingsStore.get();
    const categories = settings.categories;
    const now = Date.now();

    if (format === 'ics') {
      const events = this.scheduleStore.getEvents();
      const content = buildIcs({ events, categories, fromKey, toKey, now });
      const filename = rangeFilename(fromKey, toKey, 'ics');
      const target = await this._askSavePath(filename, 'ics', 'Выгрузить расписание в календарь');
      if (!target) return { canceled: true };
      await fs.writeFile(target, content, { mode: 0o644 });
      return {
        ok: true,
        path: target,
        format,
        label: FORMATS[format].label,
        entries: events.length,
        scopeLabel
      };
    }

    let entries = await this.store.list(fromKey, toKey);
    if (projectFilter) entries = entries.filter((entry) => entry.projectId === projectFilter);
    const projects = this.store.listProjects ? await this.store.listProjects() : [];
    const context = buildReportContext({ entries, categories, projects, fromKey, toKey, now, projectId: projectFilter });
    const ext = FORMATS[format].ext;
    const filename = rangeFilename(fromKey, toKey, ext);
    let content = '';
    if (format === 'csv') content = buildCsv(context);
    else if (format === 'report-md') content = buildMarkdownReport(context);
    else if (format === 'report-html' || format === 'report-pdf') content = buildHtmlReport(context, { theme: theme === 'dark' ? 'dark' : 'light' });
    const target = await this._askSavePath(filename, ext, `Выгрузить: ${FORMATS[format].label}`);
    if (!target) return { canceled: true };
    if (format === 'report-pdf') {
      await this._writePdf(content, target, theme);
    } else {
      await fs.writeFile(target, content, { mode: 0o644 });
    }
    return {
      ok: true,
      path: target,
      format,
      label: FORMATS[format].label,
      entries: context.summary.count,
      scopeLabel,
      period: context.period
    };
  }

  async _writePdf(html, target, theme = 'light') {
    const dir = path.join(this.dataDir, 'tmp');
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    const tmp = path.join(dir, `report-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.html`);
    await fs.writeFile(tmp, html, { mode: 0o600 });
    const dark = theme === 'dark';
    const win = new BrowserWindow({
      show: false,
      width: 1000,
      height: 1400,
      backgroundColor: dark ? '#101214' : '#ffffff',
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        javascript: false,
        backgroundThrottling: false
      }
    });
    try {
      await win.loadFile(tmp);
      const pdf = await win.webContents.printToPDF({
        printBackground: true,
        pageSize: 'A4',
        margins: { top: 0.4, bottom: 0.4, left: 0.35, right: 0.35 },
        preferCSSPageSize: true
      });
      await fs.writeFile(target, pdf, { mode: 0o644 });
    } finally {
      if (!win.isDestroyed()) win.destroy();
      fs.rm(tmp, { force: true }).catch(() => {});
    }
  }

  async _backupPayload() {
    const settings = this.settingsStore.get();
    const events = this.scheduleStore.getEvents();
    const days = await this.store.allDays();
    const planning = this.store.exportPlanning ? await this.store.exportPlanning() : { projects: [], goals: [], plans: [] };
    return {
      app: 'biblioteka',
      schema: SCHEMA_VERSION,
      appVersion: this.app.getVersion(),
      exportedAt: Date.now(),
      settings,
      schedule: { events },
      planning,
      days
    };
  }

  async createBackup() {
    const payload = await this._backupPayload();
    const filename = `biblioteka-backup-${toDayKey()}.json`;
    const target = await this._askSavePath(filename, 'json', 'Сохранить резервную копию');
    if (!target) return { canceled: true };
    await fs.writeFile(target, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 });
    return {
      ok: true,
      path: target,
      format: 'backup',
      label: 'Резервная копия',
      entries: payload.days.reduce((sum, day) => sum + day.entries.length, 0),
      days: payload.days.length,
      events: payload.schedule.events.length,
      projects: payload.planning.projects.length,
      plans: payload.planning.plans.length
    };
  }

  async automaticBackupDir() {
    const dir = path.join(this.dataDir, 'backups');
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    return dir;
  }

  async createAutomaticBackup() {
    const payload = await this._backupPayload();
    const dir = await this.automaticBackupDir();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `autobackup-${stamp}.json`;
    const target = path.join(dir, filename);
    await fs.writeFile(target, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 });
    this.logger?.info('Создана автоматическая копия', { file: filename, entries: payload.days.reduce((sum, day) => sum + day.entries.length, 0) });
    return {
      ok: true,
      path: target,
      filename,
      format: 'backup',
      entries: payload.days.reduce((sum, day) => sum + day.entries.length, 0),
      days: payload.days.length
    };
  }

  async pruneAutomaticBackups(retention) {
    const limit = Math.max(1, Math.trunc(Number(retention) || 7));
    const dir = await this.automaticBackupDir();
    let files = [];
    try {
      files = await fs.readdir(dir);
    } catch (error) {
      this.logger?.warn('Не удалось прочитать папку автоматических копий', error);
      return 0;
    }
    const backups = files
      .filter((file) => /^autobackup-.*\.json$/.test(file))
      .map((file) => ({ file, full: path.join(dir, file), mtime: 0 }));
    for (const item of backups) {
      try {
        const stat = await fs.stat(item.full);
        item.mtime = stat.mtimeMs;
      } catch {
        item.mtime = 0;
      }
    }
    backups.sort((a, b) => b.mtime - a.mtime);
    let removed = 0;
    for (const item of backups.slice(limit)) {
      try {
        await fs.rm(item.full, { force: true });
        removed += 1;
      } catch (error) {
        this.logger?.warn('Не удалось удалить старую автоматическую копию', error);
      }
    }
    if (removed) this.logger?.info('Очищены старые автоматические копии', { removed, limit });
    return removed;
  }

  async importBackup() {
    const parent = this._parent();
    const openOptions = {
      title: 'Импортировать резервную копию',
      properties: ['openFile'],
      filters: [{ name: 'Резервная копия Biblioteka', extensions: ['json'] }]
    };
    const picked = parent
      ? await dialog.showOpenDialog(parent, openOptions)
      : await dialog.showOpenDialog(openOptions);
    if (picked.canceled || !picked.filePaths[0]) return { canceled: true };
    const file = picked.filePaths[0];
    let payload;
    try {
      const result = await readJsonFile(file, null, { maxBytes: 120 * 1024 * 1024 });
      payload = result.data;
    } catch (error) {
      throw new Error(`Не удалось прочитать файл: ${error.message}`);
    }
    if (!payload || payload.app !== 'biblioteka' || !Array.isArray(payload.days)) {
      throw new Error('Это не похоже на резервную копию Biblioteka');
    }
    const entries = payload.days.reduce((sum, day) => sum + (Array.isArray(day?.entries) ? day.entries.length : 0), 0);
    const events = Array.isArray(payload.schedule?.events) ? payload.schedule.events.length : 0;
    const confirm = parent
      ? await dialog.showMessageBox(parent, {
        type: 'warning',
        buttons: ['Заменить текущие данные', 'Отмена'],
        defaultId: 1,
        cancelId: 1,
        title: 'Импорт резервной копии',
        message: `Найдено ${entries} записей за ${payload.days.length} дней и ${events} событий`,
        detail: 'Текущие записи, расписание и настройки будут заменены. Это действие нельзя отменить.'
      })
      : await dialog.showMessageBox({
        type: 'warning',
        buttons: ['Заменить текущие данные', 'Отмена'],
        defaultId: 1,
        cancelId: 1,
        title: 'Импорт резервной копии',
        message: `Найдено ${entries} записей`,
        detail: 'Текущие данные будут заменены.'
      });
    if (confirm.response !== 0) return { canceled: true };
    await this.settingsStore.replace(payload.settings);
    await this.scheduleStore.replaceAll(payload.schedule?.events || []);
    const counts = await this.store.replaceDays(payload.days);
    const planning = payload.planning && this.store.importPlanning
      ? await this.store.importPlanning(payload.planning)
      : null;
    this.logger?.info('Импортирована резервная копия', { ...counts, events, planning });
    return {
      ok: true,
      entries: counts.entries,
      days: counts.days,
      events,
      planning,
      needsRefresh: true
    };
  }

  async openBackupFolder() {
    const dir = path.join(this.dataDir, 'backups');
    await fs.mkdir(dir, { recursive: true });
    return dir;
  }
}

export function exportFileLabel(format, fromKey, toKey) {
  return `${FORMATS[format]?.label || 'Файл'} · ${formatDateNumeric(fromKey)}${fromKey === toKey ? '' : `–${formatDateNumeric(toKey)}`}`;
}

export { FORMATS };
