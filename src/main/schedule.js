import path from 'node:path';
import { SCHEMA_VERSION } from '../shared/constants.js';
import { normalizeEvent, normalizeEventPatch } from '../shared/recurrence.js';
import { quarantineFile, readJsonFile, writeJsonAtomic } from './fs-utils.js';

export class ScheduleStore {
  constructor({ dir, logger, getCategories, onChange, now }) {
    this.file = path.join(dir, 'schedule.json');
    this.logger = logger;
    this.getCategories = getCategories || (() => []);
    this.onChange = onChange || (() => {});
    this.now = now || (() => Date.now());
    this.events = [];
    this.warnings = [];
    this.queue = Promise.resolve();
  }

  async load() {
    try {
      const result = await readJsonFile(this.file, { version: SCHEMA_VERSION, events: [] });
      const rawEvents = Array.isArray(result.data?.events) ? result.data.events : [];
      const events = [];
      let skipped = 0;
      for (const raw of rawEvents) {
        try {
          events.push(normalizeEvent(raw, {
            categories: this.getCategories(),
            now: Math.max(this.now(), Number(raw?.updatedAt) || this.now())
          }));
        } catch {
          skipped += 1;
        }
      }
      if (skipped) this.warnings.push(`В расписании пропущено событий: ${skipped}.`);
      this.events = sortEvents(events);
      await this.save();
    } catch (error) {
      this.logger?.error('Не удалось прочитать расписание', error);
      await quarantineFile(this.file, this.logger);
      this.warnings.push('Файл расписания был повреждён. Создан пустой список событий.');
      this.events = [];
      await this.save();
    }
    return this.getEvents();
  }

  getEvents() {
    return structuredClone(this.events);
  }

  async save() {
    await writeJsonAtomic(this.file, {
      version: SCHEMA_VERSION,
      events: this.events,
      updatedAt: this.now()
    }, { pretty: true });
  }

  _mutate(task) {
    const run = this.queue.catch(() => {}).then(task);
    this.queue = run.catch(() => {});
    return run;
  }

  async add(input) {
    return this._mutate(async () => {
      const event = normalizeEvent(input, {
        categories: this.getCategories(),
        now: this.now()
      });
      this.events.push(event);
      this.events = sortEvents(this.events);
      await this.save();
      this.onChange({ action: 'add', event });
      return event;
    });
  }

  async update(id, patch) {
    return this._mutate(async () => {
      const index = this.events.findIndex((event) => event.id === id);
      if (index === -1) throw new Error('Событие не найдено');
      const updated = normalizeEventPatch(patch, this.events[index], {
        categories: this.getCategories(),
        now: this.now()
      });
      this.events[index] = updated;
      this.events = sortEvents(this.events);
      await this.save();
      this.onChange({ action: 'update', event: updated });
      return updated;
    });
  }

  async remove(id) {
    return this._mutate(async () => {
      const index = this.events.findIndex((event) => event.id === id);
      if (index === -1) throw new Error('Событие не найдено');
      const [removed] = this.events.splice(index, 1);
      await this.save();
      this.onChange({ action: 'delete', event: removed });
      return removed;
    });
  }

  async replaceAll(events) {
    return this._mutate(async () => {
      const normalized = [];
      for (const raw of Array.isArray(events) ? events : []) {
        try {
          normalized.push(normalizeEvent(raw, {
            categories: this.getCategories(),
            now: Math.max(this.now(), Number(raw?.updatedAt) || this.now())
          }));
        } catch {
          continue;
        }
      }
      this.events = sortEvents(normalized);
      await this.save();
      this.onChange({ action: 'replace', event: null });
      return this.getEvents();
    });
  }

  async clear() {
    return this._mutate(async () => {
      this.events = [];
      await this.save();
      this.onChange({ action: 'clear', event: null });
      return [];
    });
  }

  async reassignCategory(fromIds, toId = 'other') {
    const ids = new Set(Array.isArray(fromIds) ? fromIds : [fromIds]);
    if (!ids.size) return 0;
    return this._mutate(async () => {
      let changed = 0;
      for (const event of this.events) {
        if (ids.has(event.categoryId)) {
          event.categoryId = toId;
          event.updatedAt = this.now();
          changed += 1;
        }
      }
      if (changed) {
        await this.save();
        this.onChange({ action: 'update', event: null });
      }
      return changed;
    });
  }

  async flush() {
    await this.queue.catch(() => {});
  }
}

export function sortEvents(events) {
  return [...events].sort((a, b) => {
    if (a.startDate !== b.startDate) return a.startDate < b.startDate ? -1 : 1;
    if (a.startTime !== b.startTime) return a.startTime < b.startTime ? -1 : 1;
    return a.title.localeCompare(b.title, 'ru');
  });
}
