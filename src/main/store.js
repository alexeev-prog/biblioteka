import fsp from 'node:fs/promises';
import path from 'node:path';
import { SCHEMA_VERSION } from '../shared/constants.js';
import { addDays, endOfDayMs, isValidDayKey, startOfDayMs, toDayKey } from '../shared/date.js';
import { normalizeEntry, normalizeEntryPatch, normalizeStoredEntry } from '../shared/entry.js';
import { ensureDir, listJsonFiles, quarantineFile, readJsonFile, removeFile, writeJsonAtomic } from './fs-utils.js';

const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.json$/;

function emptyDay(key) {
  return { version: SCHEMA_VERSION, key, entries: [], updatedAt: 0 };
}

function stripDayKey(entry) {
  const { dayKey, ...rest } = entry;
  return rest;
}

export class EntryStore {
  constructor({ dir, logger, getCategories, onChange, now }) {
    this.dir = path.join(dir, 'days');
    this.logger = logger;
    this.getCategories = getCategories || (() => []);
    this.onChange = onChange || (() => {});
    this.now = now || (() => Date.now());
    this.cache = new Map();
    this.index = new Map();
    this.warnings = [];
    this.mutationQueue = Promise.resolve();
  }

  async init() {
    await ensureDir(this.dir);
  }

  _warn(message) {
    if (this.warnings.includes(message)) return;
    if (this.warnings.length >= 12) return;
    this.warnings.push(message);
    this.logger?.warn(message);
  }

  dayFile(key) {
    if (!isValidDayKey(key)) throw new Error('Некорректная дата');
    return path.join(this.dir, `${key}.json`);
  }

  _indexEntries(entries, dayKey) {
    for (const entry of entries) this.index.set(entry.id, dayKey);
  }

  async _readDay(key) {
    if (!isValidDayKey(key)) return emptyDay(key);
    const file = this.dayFile(key);
    let result;
    try {
      result = await readJsonFile(file, null);
    } catch (error) {
      this.logger?.error(`Ошибка чтения дня ${key}`, error);
      await quarantineFile(file, this.logger);
      this._warn(`Файл за ${key} повреждён. Он сохранён рядом с данными, день открыт пустым.`);
      return emptyDay(key);
    }
    if (result.missing) return emptyDay(key);
    const cached = this.cache.get(key);
    if (cached && cached.mtimeMs === result.mtimeMs) return cached.data;
    const rawEntries = Array.isArray(result.data?.entries) ? result.data.entries : [];
    const entries = [];
    let skipped = 0;
    for (const raw of rawEntries) {
      const normalized = normalizeStoredEntry(raw, { categories: this.getCategories() });
      if (normalized) entries.push(normalized);
      else skipped += 1;
    }
    if (skipped > 0) {
      this._warn(`В дне ${key} пропущено записей: ${skipped}.`);
    }
    entries.sort((a, b) => a.start - b.start || a.createdAt - b.createdAt);
    const day = {
      version: SCHEMA_VERSION,
      key,
      entries,
      updatedAt: Number(result.data?.updatedAt) || 0
    };
    this.cache.set(key, { mtimeMs: result.mtimeMs, data: day });
    this._indexEntries(entries, key);
    return day;
  }

  async _saveDay(day) {
    const data = {
      version: SCHEMA_VERSION,
      key: day.key,
      entries: day.entries.map(stripDayKey).sort((a, b) => a.start - b.start || a.createdAt - b.createdAt),
      updatedAt: this.now()
    };
    const file = await writeJsonAtomic(this.dayFile(day.key), data);
    const stat = await fsp.stat(file);
    day.updatedAt = data.updatedAt;
    this.cache.set(day.key, { mtimeMs: stat.mtimeMs, data: day });
    this._indexEntries(day.entries, day.key);
    return day;
  }

  _mutate(task) {
    const run = this.mutationQueue.catch(() => {}).then(task);
    this.mutationQueue = run.catch(() => {});
    return run;
  }

  async _locate(id, hintDayKey = null) {
    if (hintDayKey && isValidDayKey(hintDayKey)) {
      const day = await this._readDay(hintDayKey);
      const entry = day.entries.find((item) => item.id === id);
      if (entry) return { day, entry, dayKey: hintDayKey };
    }
    const known = this.index.get(id);
    if (known) {
      const day = await this._readDay(known);
      const entry = day.entries.find((item) => item.id === id);
      if (entry) return { day, entry, dayKey: known };
    }
    const today = toDayKey(this.now());
    for (let offset = 0; offset < 180; offset += 1) {
      const key = addDays(today, -offset);
      if (key === hintDayKey) continue;
      const day = await this._readDay(key);
      const entry = day.entries.find((item) => item.id === id);
      if (entry) return { day, entry, dayKey: key };
    }
    return null;
  }

  async list(fromKey, toKey, options = {}) {
    if (!isValidDayKey(fromKey) || !isValidDayKey(toKey)) throw new Error('Некорректный диапазон дат');
    if (fromKey > toKey) return [];
    const now = options.now || this.now();
    const startKey = addDays(fromKey, -1);
    const keys = [];
    let cursor = startKey;
    let guard = 0;
    while (cursor <= toKey && guard < 800) {
      keys.push(cursor);
      cursor = addDays(cursor, 1);
      guard += 1;
    }
    const days = await Promise.all(keys.map((key) => this._readDay(key)));
    const fromMs = startOfDayMs(fromKey);
    const toMs = endOfDayMs(toKey);
    const seen = new Set();
    const out = [];
    for (const day of days) {
      for (const entry of day.entries) {
        if (seen.has(entry.id)) continue;
        if (entry.start < toMs && entry.end > fromMs) {
          seen.add(entry.id);
          out.push({ ...entry, dayKey: day.key });
        }
      }
    }
    out.sort((a, b) => a.start - b.start || a.createdAt - b.createdAt);
    return out;
  }

  async getEntry(id, options = {}) {
    const found = await this._locate(id, options.dayKey);
    if (!found) return null;
    return { ...found.entry, dayKey: found.dayKey };
  }

  async add(input, options = {}) {
    return this._mutate(async () => {
      const now = options.now || this.now();
      const entry = normalizeEntry(input, {
        categories: this.getCategories(),
        now,
        preserveCreatedAt: options.preserveCreatedAt !== false
      });
      const dayKey = toDayKey(entry.start);
      const day = await this._readDay(dayKey);
      if (day.entries.some((item) => item.id === entry.id)) {
        throw new Error('Запись с таким идентификатором уже существует');
      }
      day.entries.push(entry);
      await this._saveDay(day);
      this.onChange({ action: 'add', dayKeys: [dayKey], entry: { ...entry, dayKey } });
      return { ...entry, dayKey };
    });
  }

  async update(id, patch, options = {}) {
    return this._mutate(async () => {
      const now = options.now || this.now();
      const found = await this._locate(id, options.dayKey);
      if (!found) throw new Error('Запись не найдена');
      const updated = normalizeEntryPatch(patch, found.entry, {
        categories: this.getCategories(),
        now
      });
      const newDayKey = toDayKey(updated.start);
      if (newDayKey === found.dayKey) {
        found.day.entries = found.day.entries.map((item) => (item.id === id ? updated : item));
        await this._saveDay(found.day);
      } else {
        found.day.entries = found.day.entries.filter((item) => item.id !== id);
        await this._saveDay(found.day);
        const nextDay = await this._readDay(newDayKey);
        nextDay.entries = nextDay.entries.filter((item) => item.id !== id);
        nextDay.entries.push(updated);
        await this._saveDay(nextDay);
      }
      this.onChange({
        action: 'update',
        dayKeys: [...new Set([found.dayKey, newDayKey])],
        entry: { ...updated, dayKey: newDayKey }
      });
      return { ...updated, dayKey: newDayKey };
    });
  }

  async remove(id, options = {}) {
    return this._mutate(async () => {
      const found = await this._locate(id, options.dayKey);
      if (!found) throw new Error('Запись не найдена');
      found.day.entries = found.day.entries.filter((item) => item.id !== id);
      await this._saveDay(found.day);
      this.index.delete(id);
      const removed = { ...found.entry, dayKey: found.dayKey };
      this.onChange({ action: 'delete', dayKeys: [found.dayKey], entry: removed });
      return removed;
    });
  }

  async restore(input, options = {}) {
    return this._mutate(async () => {
      const now = options.now || this.now();
      const entry = normalizeEntry(
        {
          ...input,
          id: input.id,
          source: input.source || 'manual'
        },
        { categories: this.getCategories(), now, preserveCreatedAt: true }
      );
      const dayKey = toDayKey(entry.start);
      const day = await this._readDay(dayKey);
      if (day.entries.some((item) => item.id === entry.id)) {
        return { ...entry, dayKey };
      }
      day.entries.push(entry);
      await this._saveDay(day);
      this.onChange({ action: 'add', dayKeys: [dayKey], entry: { ...entry, dayKey } });
      return { ...entry, dayKey };
    });
  }

  async allDays() {
    const files = await listJsonFiles(this.dir);
    const keys = files
      .map((name) => DAY_FILE.exec(name)?.[1])
      .filter(Boolean)
      .sort();
    const days = [];
    for (const key of keys) {
      const day = await this._readDay(key);
      if (day.entries.length) days.push({ key, entries: day.entries.map(stripDayKey) });
    }
    return days;
  }

  async counts() {
    const days = await this.allDays();
    return {
      days: days.length,
      entries: days.reduce((sum, day) => sum + day.entries.length, 0)
    };
  }

  async replaceDays(days) {
    return this._mutate(async () => {
      const normalized = new Map();
      for (const day of Array.isArray(days) ? days : []) {
        const key = typeof day?.key === 'string' ? day.key : '';
        if (!isValidDayKey(key)) continue;
        const entries = [];
        for (const raw of Array.isArray(day.entries) ? day.entries : []) {
          const normalizedEntry = normalizeStoredEntry(raw, { categories: this.getCategories() });
          if (normalizedEntry) entries.push(normalizedEntry);
        }
        if (entries.length) normalized.set(key, entries);
      }
      await this.clearAllFiles();
      for (const [key, entries] of normalized.entries()) {
        const day = { ...emptyDay(key), entries };
        await this._saveDay(day);
      }
      this.onChange({ action: 'replace', dayKeys: [...normalized.keys()] });
      return { days: normalized.size, entries: [...normalized.values()].reduce((sum, entries) => sum + entries.length, 0) };
    });
  }

  async clearAllFiles() {
    const files = await listJsonFiles(this.dir);
    await Promise.all(files.map((name) => removeFile(path.join(this.dir, name))));
    this.cache.clear();
    this.index.clear();
  }

  async reassignCategory(fromIds, toId = 'other') {
    const ids = new Set(Array.isArray(fromIds) ? fromIds : [fromIds]);
    if (!ids.size) return { entries: 0, days: [] };
    return this._mutate(async () => {
      const files = await listJsonFiles(this.dir);
      const changedDays = [];
      let changedEntries = 0;
      for (const name of files) {
        const key = DAY_FILE.exec(name)?.[1];
        if (!key) continue;
        const day = await this._readDay(key);
        let changed = 0;
        for (const entry of day.entries) {
          if (ids.has(entry.categoryId)) {
            entry.categoryId = toId;
            entry.updatedAt = this.now();
            changed += 1;
          }
        }
        if (changed) {
          await this._saveDay(day);
          changedDays.push(key);
          changedEntries += changed;
        }
      }
      if (changedDays.length) {
        this.onChange({ action: 'update', dayKeys: changedDays, entry: null });
      }
      return { entries: changedEntries, days: changedDays };
    });
  }

  async clearAll() {
    return this._mutate(async () => {
      await this.clearAllFiles();
      this.onChange({ action: 'clear', dayKeys: [] });
      return { ok: true };
    });
  }

  async flush() {
    await this.mutationQueue.catch(() => {});
  }
}
