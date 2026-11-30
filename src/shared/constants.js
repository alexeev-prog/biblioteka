export const APP_NAME = 'Biblioteka';
export const APP_ID = 'io.github.biblioteka';
export const APP_PROTOCOL = 'app';
export const APP_HOST = 'bundle';
export const SCHEMA_VERSION = 1;

export const MINUTE_MS = 60_000;
export const HOUR_MS = 3_600_000;
export const MAX_ENTRY_MS = 24 * HOUR_MS;
export const MAX_TIMER_MS = 12 * HOUR_MS;

export const ENTRY_SOURCES = Object.freeze(['auto', 'manual', 'import']);
export const ENTRY_SOURCE_LABELS = Object.freeze({
  auto: 'Автоматически',
  manual: 'Вручную',
  import: 'Импорт'
});

export const THEMES = Object.freeze(['system', 'light', 'dark']);
export const PROVIDERS = Object.freeze(['auto', 'gnome', 'atspi', 'x11', 'sway', 'hyprland', 'kdotool', 'off']);
export const FOCUS_PRESETS = Object.freeze([25, 45, 60, 90]);

export const EXPORT_FORMATS = Object.freeze(['csv', 'report-md', 'report-html', 'report-pdf', 'backup', 'ics']);

export const RE_DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
export const RE_CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
export const RE_ID = /^[a-zA-Z0-9_-]{2,64}$/;

export const SAMPLE_MIN_SECONDS = 5;
export const SAMPLE_MAX_SECONDS = 300;
export const IDLE_MIN_MINUTES = 1;
export const IDLE_MAX_MINUTES = 120;
