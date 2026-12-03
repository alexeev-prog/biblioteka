import { ENTRY_SOURCES, MAX_ENTRY_MS, RE_ID } from './constants.js';

export class ValidationError extends Error {
  constructor(message, field = null) {
    super(message);
    this.name = 'ValidationError';
    this.field = field;
  }
}

export function makeId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function sanitizeText(value, max = 160) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028\u2029]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function sanitizeNote(value, max = 4000) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

const WINDOW_APP_SUFFIXES = [
  'mozilla firefox',
  'google chrome',
  'chromium',
  'microsoft edge',
  'brave',
  'visual studio code',
  'visual studio code - insiders',
  'cursor',
  'safari',
  'thunderbird'
];

export function cleanWindowTitle(title, app) {
  let value = sanitizeText(title, 240);
  if (!value) return '';
  const appName = sanitizeText(app, 80);
  const suffixes = new Set();
  if (appName) suffixes.add(appName);
  const appKey = appName.toLowerCase();
  if (appKey.includes('firefox') || appKey === 'navigator') suffixes.add('Mozilla Firefox');
  if (appKey.includes('chrome')) suffixes.add('Google Chrome');
  if (appKey.includes('chromium')) suffixes.add('Chromium');
  if (appKey.includes('edge')) suffixes.add('Microsoft Edge');
  if (appKey.includes('brave')) suffixes.add('Brave');
  if (appKey === 'code' || appKey.includes('vscode')) suffixes.add('Visual Studio Code');
  if (appKey.includes('cursor')) suffixes.add('Cursor');
  if (appKey.includes('safari')) suffixes.add('Safari');
  if (appKey.includes('thunderbird')) suffixes.add('Thunderbird');
  for (const suffix of suffixes) {
    if (!suffix) continue;
    const escaped = suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    value = value.replace(new RegExp(`\\s+[—–-]\\s+${escaped}\\s*$`, 'i'), '');
    value = value.replace(new RegExp(`^${escaped}\\s*[—–-]\\s*`, 'i'), '');
  }
  for (const suffix of WINDOW_APP_SUFFIXES) {
    const escaped = suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    value = value.replace(new RegExp(`\\s+[—–-]\\s+${escaped}\\s*$`, 'i'), '');
  }
  value = value.replace(/^[●•*]\s*/, '').trim();
  return value.slice(0, 160);
}

export function normalizeEntry(input, { categories = [], now = Date.now(), id = null, preserveCreatedAt = true } = {}) {
  if (!input || typeof input !== 'object') throw new ValidationError('Некорректная запись', 'entry');
  const title = sanitizeText(input.title, 160);
  if (!title) throw new ValidationError('Укажите название записи', 'title');
  const start = Math.round(Number(input.start));
  const end = Math.round(Number(input.end));
  if (!Number.isFinite(start) || !Number.isFinite(end)) throw new ValidationError('Некорректное время записи', 'time');
  if (start < Date.UTC(2000, 0, 1)) throw new ValidationError('Дата начала слишком ранняя', 'start');
  if (end <= start) throw new ValidationError('Время окончания должно быть позже начала', 'end');
  if (end - start > MAX_ENTRY_MS) throw new ValidationError('Запись не может длиться больше 24 часов', 'end');
  if (end > now + 2 * 60_000) throw new ValidationError('Запись не может закончиться в будущем', 'end');
  if (start > now + 2 * 60_000) throw new ValidationError('Запись не может начаться в будущем', 'start');
  const categoryIds = new Set(categories.map((category) => category.id));
  const categoryId = categoryIds.has(input.categoryId) ? input.categoryId : 'other';
  const source = ENTRY_SOURCES.includes(input.source) ? input.source : 'manual';
  const projectId = RE_ID.test(String(input.projectId || '')) ? String(input.projectId) : null;
  const entryId = RE_ID.test(String(input.id || '')) ? String(input.id) : (id || makeId());
  const createdAt = preserveCreatedAt && Number.isFinite(Number(input.createdAt))
    ? Math.min(Number(input.createdAt), now)
    : now;
  return {
    id: entryId,
    title,
    categoryId,
    start,
    end,
    source,
    projectId,
    app: sanitizeText(input.app, 80) || null,
    note: sanitizeNote(input.note),
    createdAt,
    updatedAt: now
  };
}

export function normalizeStoredEntry(input, { categories = [] } = {}) {
  if (!input || typeof input !== 'object') return null;
  const title = sanitizeText(input.title, 160);
  const start = Math.round(Number(input.start));
  const end = Math.round(Number(input.end));
  if (!title || !Number.isFinite(start) || !Number.isFinite(end)) return null;
  if (start < Date.UTC(2000, 0, 1) || end <= start || end - start > MAX_ENTRY_MS) return null;
  const categoryIds = new Set(categories.map((category) => category.id));
  const categoryId = categoryIds.has(input.categoryId) ? input.categoryId : 'other';
  const source = ENTRY_SOURCES.includes(input.source) ? input.source : 'import';
  const projectId = RE_ID.test(String(input.projectId || '')) ? String(input.projectId) : null;
  const id = RE_ID.test(String(input.id || '')) ? String(input.id) : null;
  if (!id) return null;
  return {
    id,
    title,
    categoryId,
    start,
    end,
    source,
    projectId,
    app: sanitizeText(input.app, 80) || null,
    note: sanitizeNote(input.note),
    createdAt: Number.isFinite(Number(input.createdAt)) ? Number(input.createdAt) : start,
    updatedAt: Number.isFinite(Number(input.updatedAt)) ? Number(input.updatedAt) : end
  };
}

export function normalizeEntryPatch(patch, current, options = {}) {
  if (!current) throw new ValidationError('Запись не найдена', 'entry');
  const merged = {
    ...current,
    ...(patch && typeof patch === 'object' ? patch : {}),
    id: current.id,
    createdAt: current.createdAt,
    updatedAt: options.now || Date.now()
  };
  return normalizeEntry(merged, { ...options, id: current.id });
}

export function clipEntry(entry, fromMs, toMs, now = Date.now()) {
  const start = Math.max(Number(entry.start) || 0, fromMs);
  const rawEnd = Number(entry.end);
  const end = Math.min(Number.isFinite(rawEnd) ? rawEnd : now, toMs, now);
  if (!(end > start)) return null;
  return { ...entry, start, end };
}

export function entryMs(entry, now = Date.now()) {
  const end = Math.min(Number(entry.end) || now, now);
  return Math.max(0, end - (Number(entry.start) || 0));
}

export function entryOverlaps(entry, fromMs, toMs) {
  const start = Number(entry.start) || 0;
  const end = Number(entry.end) || 0;
  return start < toMs && end > fromMs;
}

export function entrySourceLabel(source) {
  return source === 'auto' ? 'Автоматически' : source === 'import' ? 'Импорт' : 'Вручную';
}
