import path from 'node:path';
import { SCHEMA_VERSION } from '../shared/constants.js';
import { reminderCandidates } from '../shared/recurrence.js';
import { readJsonFile, writeJsonAtomic } from './fs-utils.js';

const KEEP_MS = 14 * 24 * 60 * 60 * 1000;
const LOOKBACK_MS = 5 * 60 * 1000;

export class ReminderService {
  constructor({ dir, logger, getSettings, getEvents, notify, routeForDate, now }) {
    this.file = path.join(dir, 'reminders-fired.json');
    this.logger = logger;
    this.getSettings = getSettings;
    this.getEvents = getEvents;
    this.notify = notify;
    this.routeForDate = routeForDate || ((dateKey) => `#/schedule/${dateKey}`);
    this.now = now || (() => Date.now());
    this.fired = new Map();
    this.lastTickAt = 0;
    this.queue = Promise.resolve();
    this.loaded = false;
  }

  async load() {
    try {
      const result = await readJsonFile(this.file, { version: SCHEMA_VERSION, fired: {} });
      const fired = result.data?.fired && typeof result.data.fired === 'object' ? result.data.fired : {};
      for (const [key, timestamp] of Object.entries(fired)) {
        if (Number.isFinite(Number(timestamp))) this.fired.set(key, Number(timestamp));
      }
      this.lastTickAt = this.now() - 15_000;
      this.loaded = true;
      this.prune();
    } catch (error) {
      this.logger?.warn('Не удалось прочитать отметки напоминаний', error);
      this.fired = new Map();
      this.lastTickAt = this.now() - 15_000;
      this.loaded = true;
    }
  }

  prune() {
    const cutoff = this.now() - KEEP_MS;
    for (const [key, timestamp] of this.fired.entries()) {
      if (timestamp < cutoff) this.fired.delete(key);
    }
    if (this.fired.size > 3000) {
      const sorted = [...this.fired.entries()].sort((a, b) => a[1] - b[1]);
      this.fired = new Map(sorted.slice(-2000));
    }
  }

  async tick() {
    if (!this.loaded) return;
    const settings = this.getSettings();
    const now = this.now();
    const from = Math.max(this.lastTickAt || now - 15_000, now - LOOKBACK_MS);
    this.lastTickAt = now;
    if (!settings.notifications.enabled || !settings.notifications.reminders) return;
    const events = this.getEvents();
    const candidates = reminderCandidates(events, from, now + 500);
    let changed = false;
    for (const candidate of candidates) {
      const key = `${candidate.id}|${candidate.fireAt}`;
      if (this.fired.has(key)) continue;
      this.fired.set(key, now);
      changed = true;
      const minutes = Number(candidate.reminderMin) || 0;
      this.notify({
        title: minutes > 0 ? `Скоро: ${candidate.title}` : `Сейчас: ${candidate.title}`,
        body: this.buildBody(candidate),
        route: this.routeForDate(candidate.dateKey)
      });
    }
    if (changed) {
      this.prune();
      await this.save();
    }
  }

  buildBody(occurrence) {
    const start = new Date(occurrence.startMs);
    const end = new Date(occurrence.endMs);
    const time = `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}–${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`;
    return occurrence.note ? `${time}\n${occurrence.note}` : time;
  }

  async save() {
    const fired = Object.fromEntries(this.fired.entries());
    this.queue = this.queue.then(() => writeJsonAtomic(this.file, {
      version: SCHEMA_VERSION,
      fired
    }, { pretty: false })).catch((error) => {
      this.logger?.warn('Не удалось сохранить отметки напоминаний', error);
    });
    await this.queue;
  }

  async flush() {
    await this.queue.catch(() => {});
  }
}
