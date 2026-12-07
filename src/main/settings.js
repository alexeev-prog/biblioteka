import path from 'node:path';
import { SCHEMA_VERSION, PROVIDERS, THEMES } from '../shared/constants.js';
import { cloneDefaultCategories, cloneDefaultRules, validateCategories, validateRules } from '../shared/categories.js';
import { normalizeExcludePatterns } from '../shared/activity.js';
import { normalizeAccent } from '../shared/theme.js';
import { quarantineFile, readJsonFile, writeJsonAtomic } from './fs-utils.js';

const MIN_WIDTH = 960;
const MAX_WIDTH = 4096;
const MIN_HEIGHT = 640;
const MAX_HEIGHT = 3200;

function clampNumber(value, min, max, fallback) {
  const number = Math.trunc(Number(value));
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function bool(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

export function buildDefaultSettings() {
  return {
    version: SCHEMA_VERSION,
    theme: 'system',
    createdAt: Date.now(),
    ui: {
      zoom: 100,
      timelineZoom: 88,
      dayMode: 'timeline',
      accent: 'green',
      showNotes: true,
      density: 'comfortable'
    },
    onboarding: {
      done: false
    },
    tracking: {
      enabled: true,
      captureTitles: true,
      sampleSeconds: 20,
      idleMinutes: 5,
      provider: 'auto',
      excludePatterns: []
    },
    notifications: {
      enabled: true,
      reminders: true,
      focus: true
    },
    startup: {
      autostart: false,
      closeToTray: false,
      shortcut: 'CommandOrControl+Shift+B',
      shortcutEnabled: true,
      trayHintShown: false
    },
    window: {
      width: 1380,
      height: 900,
      maximized: false
    },
    focus: {
      defaultMinutes: 25
    },
    updates: {
      checkOnStart: true,
      autoInstall: false
    },
    backups: {
      enabled: false,
      interval: 'weekly',
      retention: 7
    },
    export: {
      format: 'report-md',
      scope: 'week',
      theme: 'light'
    },
    categories: cloneDefaultCategories(),
    rules: cloneDefaultRules()
  };
}

export function normalizeSettings(raw) {
  const defaults = buildDefaultSettings();
  const source = raw && typeof raw === 'object' ? raw : {};
  const categories = validateCategories(source.categories || defaults.categories);
  const categoryIds = new Set(categories.map((category) => category.id));
  const rules = validateRules(source.rules || defaults.rules, categories).filter((rule) => categoryIds.has(rule.categoryId));
  const tracking = source.tracking && typeof source.tracking === 'object' ? source.tracking : {};
  const notifications = source.notifications && typeof source.notifications === 'object' ? source.notifications : {};
  const startup = source.startup && typeof source.startup === 'object' ? source.startup : {};
  const window = source.window && typeof source.window === 'object' ? source.window : {};
  const ui = source.ui && typeof source.ui === 'object' ? source.ui : {};
  const focus = source.focus && typeof source.focus === 'object' ? source.focus : {};
  const updates = source.updates && typeof source.updates === 'object' ? source.updates : {};
  const backups = source.backups && typeof source.backups === 'object' ? source.backups : {};
  const exportPrefs = source.export && typeof source.export === 'object' ? source.export : {};
  const onboarding = source.onboarding && typeof source.onboarding === 'object' ? source.onboarding : {};

  let theme = THEMES.includes(source.theme) ? source.theme : defaults.theme;
  let provider = PROVIDERS.includes(tracking.provider) ? tracking.provider : defaults.tracking.provider;
  let format = ['csv', 'report-md', 'report-html', 'report-pdf', 'backup', 'ics'].includes(exportPrefs.format)
    ? exportPrefs.format
    : defaults.export.format;
  let scope = ['day', 'week', 'month', 'range'].includes(exportPrefs.scope) ? exportPrefs.scope : defaults.export.scope;
  const exportTheme = ['light', 'dark'].includes(exportPrefs.theme) ? exportPrefs.theme : defaults.export.theme;
  const shortcut = typeof startup.shortcut === 'string'
    ? startup.shortcut.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 64)
    : defaults.startup.shortcut;

  const updatesNormalized = {
    checkOnStart: bool(updates.checkOnStart, defaults.updates.checkOnStart),
    autoInstall: bool(updates.autoInstall, defaults.updates.autoInstall)
  };
  const backupsInterval = ['daily', 'weekly', 'monthly'].includes(backups.interval)
    ? backups.interval
    : defaults.backups.interval;
  const backupsNormalized = {
    enabled: bool(backups.enabled, defaults.backups.enabled),
    interval: backupsInterval,
    retention: clampNumber(backups.retention, 1, 60, defaults.backups.retention)
  };

  const autostart = bool(startup.autostart, false);
  const closeToTray = bool(startup.closeToTray, false) || autostart;
  return {
    version: SCHEMA_VERSION,
    theme,
    ui: {
      zoom: clampNumber(ui.zoom, 80, 160, 100),
      timelineZoom: clampNumber(ui.timelineZoom, 64, 128, 88),
      dayMode: ['timeline', 'list'].includes(ui.dayMode) ? ui.dayMode : 'timeline',
      accent: normalizeAccent(ui.accent),
      showNotes: bool(ui.showNotes, true),
      density: ['comfortable', 'compact', 'cozy'].includes(ui.density) ? ui.density : 'comfortable'
    },
    createdAt: Number.isFinite(Number(source.createdAt)) ? Number(source.createdAt) : defaults.createdAt,
    onboarding: {
      done: bool(onboarding.done, false)
    },
    tracking: {
      enabled: bool(tracking.enabled, true),
      captureTitles: bool(tracking.captureTitles, true),
      sampleSeconds: clampNumber(tracking.sampleSeconds, 5, 300, 20),
      idleMinutes: clampNumber(tracking.idleMinutes, 1, 120, 5),
      provider,
      excludePatterns: normalizeExcludePatterns(tracking.excludePatterns)
    },
    notifications: {
      enabled: bool(notifications.enabled, true),
      reminders: bool(notifications.reminders, true),
      focus: bool(notifications.focus, true)
    },
    startup: {
      autostart,
      closeToTray,
      shortcut,
      shortcutEnabled: bool(startup.shortcutEnabled, true),
      trayHintShown: bool(startup.trayHintShown, false)
    },
    window: {
      width: clampNumber(window.width, MIN_WIDTH, MAX_WIDTH, 1380),
      height: clampNumber(window.height, MIN_HEIGHT, MAX_HEIGHT, 900),
      maximized: bool(window.maximized, false)
    },
    focus: {
      defaultMinutes: clampNumber(focus.defaultMinutes, 5, 180, 25)
    },
    updates: updatesNormalized,
    backups: backupsNormalized,
    export: { format, scope, theme: exportTheme },
    categories,
    rules
  };
}

export class SettingsStore {
  constructor({ dir, logger }) {
    this.dir = dir;
    this.file = path.join(dir, 'settings.json');
    this.logger = logger;
    this.warnings = [];
    this.data = buildDefaultSettings();
    this.queue = Promise.resolve();
  }

  _enqueue(task) {
    const run = this.queue.catch(() => {}).then(task);
    this.queue = run.catch(() => {});
    return run;
  }

  async load() {
    try {
      const result = await readJsonFile(this.file, null);
      if (result.missing || !result.data) {
        this.data = buildDefaultSettings();
        await this.save();
        return this.get();
      }
      const previousVersion = Number(result.data.version) || 0;
      this.data = normalizeSettings(result.data);
      if (previousVersion !== SCHEMA_VERSION) {
        this.logger.info(`Настройки обновлены с версии ${previousVersion} до ${SCHEMA_VERSION}`);
      }
      await this.save();
    } catch (error) {
      this.logger.error('Не удалось прочитать настройки', error);
      await quarantineFile(this.file, this.logger);
      this.warnings.push('Файл настроек был повреждён. Созданы настройки по умолчанию.');
      this.data = buildDefaultSettings();
      await this.save();
    }
    return this.get();
  }

  get() {
    return structuredClone(this.data);
  }

  async save() {
    await writeJsonAtomic(this.file, this.data, { pretty: true });
  }

  async patch(partial) {
    return this._enqueue(async () => {
      if (!partial || typeof partial !== 'object') throw new Error('Некорректные настройки');
      const next = structuredClone(this.data);
      const sections = ['ui', 'tracking', 'notifications', 'startup', 'window', 'focus', 'onboarding', 'export', 'updates', 'backups'];
      for (const section of sections) {
        if (partial[section] && typeof partial[section] === 'object') {
          next[section] = { ...next[section], ...partial[section] };
        }
      }
      if (typeof partial.theme === 'string') next.theme = partial.theme;
      if (Array.isArray(partial.categories)) next.categories = partial.categories;
      if (Array.isArray(partial.rules)) next.rules = partial.rules;
      this.data = normalizeSettings(next);
      await this.save();
      return this.get();
    });
  }

  async replace(settings) {
    return this._enqueue(async () => {
      this.data = normalizeSettings(settings);
      await this.save();
      return this.get();
    });
  }

  async completeOnboarding(enableTracking = true) {
    return this._enqueue(async () => {
      const next = structuredClone(this.data);
      next.onboarding.done = true;
      next.tracking.enabled = Boolean(enableTracking);
      this.data = normalizeSettings(next);
      await this.save();
      return this.get();
    });
  }
}
