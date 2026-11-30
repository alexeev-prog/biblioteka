import {
  addDays,
  clockToMs,
  dayParts,
  diffCalendarDays,
  formatDayShort,
  isValidDayKey,
  parseClock,
  rangeDays,
  startOfWeek,
  toDayKey,
  weekdayIso
} from './date.js';
import { MAX_ENTRY_MS, RE_CLOCK, RE_ID } from './constants.js';
import { makeId, sanitizeNote, sanitizeText, ValidationError } from './entry.js';
import { pluralRu } from './format.js';

export const RECURRENCE_FREQS = Object.freeze(['none', 'daily', 'weekly', 'monthly']);
const MINUTE = 60_000;

export function normalizeRecurrence(input, startDate) {
  const source = input && typeof input === 'object' ? input : {};
  const freq = RECURRENCE_FREQS.includes(source.freq) ? source.freq : 'none';
  let interval = Math.trunc(Number(source.interval));
  if (!Number.isFinite(interval) || interval < 1) interval = 1;
  interval = Math.min(interval, 30);
  let weekdays = Array.isArray(source.weekdays)
    ? [...new Set(source.weekdays.map((value) => Number(value)).filter((value) => value >= 1 && value <= 7))].sort((a, b) => a - b)
    : [];
  if (freq === 'weekly' && !weekdays.length) weekdays = [weekdayIso(startDate)];
  if (freq !== 'weekly') weekdays = [];
  const until = typeof source.until === 'string' && isValidDayKey(source.until) ? source.until : null;
  if (freq === 'none') {
    return { freq, interval: 1, weekdays: [], until: null };
  }
  if (until && until < startDate) throw new ValidationError('Дата окончания повторения раньше начала', 'until');
  return { freq, interval, weekdays, until };
}

export function normalizeEvent(input, { categories = [], now = Date.now(), id = null } = {}) {
  if (!input || typeof input !== 'object') throw new ValidationError('Некорректное событие', 'event');
  const title = sanitizeText(input.title, 160);
  if (!title) throw new ValidationError('Укажите название события', 'title');
  const startDate = String(input.startDate || '');
  if (!isValidDayKey(startDate)) throw new ValidationError('Укажите дату события', 'startDate');
  const startTime = String(input.startTime || '');
  if (!RE_CLOCK.test(startTime)) throw new ValidationError('Укажите время начала', 'startTime');
  const durationMin = Math.trunc(Number(input.durationMin));
  if (!Number.isFinite(durationMin) || durationMin < 5 || durationMin > 1440) {
    throw new ValidationError('Длительность должна быть от 5 минут до 24 часов', 'durationMin');
  }
  let reminderMin = Math.trunc(Number(input.reminderMin));
  if (!Number.isFinite(reminderMin) || reminderMin < 0) reminderMin = 10;
  reminderMin = Math.min(reminderMin, 1440);
  const recurrence = normalizeRecurrence(input.recurrence, startDate);
  const categoryIds = new Set(categories.map((category) => category.id));
  const categoryId = categoryIds.has(input.categoryId) ? input.categoryId : 'other';
  const eventId = RE_ID.test(String(input.id || '')) ? String(input.id) : (id || `ev-${makeId()}`);
  if (eventId.length > 64) throw new ValidationError('Некорректный идентификатор события', 'id');
  const createdAt = Number.isFinite(Number(input.createdAt)) ? Math.min(Number(input.createdAt), now) : now;
  return {
    id: eventId,
    title,
    note: sanitizeNote(input.note, 2000),
    categoryId,
    startDate,
    startTime,
    durationMin,
    reminderMin,
    recurrence,
    createdAt,
    updatedAt: now
  };
}

export function normalizeEventPatch(patch, current, options = {}) {
  if (!current) throw new ValidationError('Событие не найдено', 'event');
  const merged = {
    ...current,
    ...(patch && typeof patch === 'object' ? patch : {}),
    id: current.id,
    createdAt: current.createdAt
  };
  return normalizeEvent(merged, { ...options, id: current.id });
}

export function eventDurationMs(event) {
  return Math.max(0, Number(event.durationMin) || 0) * MINUTE;
}

export function eventOccursOn(event, dayKey) {
  if (!event || !isValidDayKey(dayKey)) return false;
  if (dayKey < event.startDate) return false;
  const until = event.recurrence?.until;
  if (until && dayKey > until) return false;
  const freq = event.recurrence?.freq || 'none';
  if (freq === 'none') return dayKey === event.startDate;
  const interval = Math.max(1, Number(event.recurrence?.interval) || 1);
  const diff = diffCalendarDays(event.startDate, dayKey);
  if (diff < 0) return false;
  if (freq === 'daily') return diff % interval === 0;
  if (freq === 'weekly') {
    const weekdays = event.recurrence?.weekdays || [];
    if (weekdays.length && !weekdays.includes(weekdayIso(dayKey))) return false;
    const weekDiff = diffCalendarDays(startOfWeek(event.startDate), startOfWeek(dayKey)) / 7;
    return weekDiff >= 0 && Math.round(weekDiff) % interval === 0;
  }
  if (freq === 'monthly') {
    const from = dayParts(event.startDate);
    const to = dayParts(dayKey);
    if (!from || !to) return false;
    const months = (to.year - from.year) * 12 + (to.month - from.month);
    return months >= 0 && months % interval === 0 && to.day === from.day;
  }
  return false;
}

export function makeOccurrence(event, dayKey) {
  const startMs = clockToMs(dayKey, event.startTime);
  const durationMs = eventDurationMs(event);
  return {
    id: `${event.id}:${dayKey}:${event.startTime}`,
    eventId: event.id,
    dateKey: dayKey,
    startMs,
    endMs: startMs + durationMs,
    title: event.title,
    note: event.note,
    categoryId: event.categoryId,
    reminderMin: event.reminderMin,
    recurrence: event.recurrence,
    durationMin: event.durationMin
  };
}

export function expandOccurrences(event, fromKey, toKey, options = {}) {
  const limit = Math.min(5000, Math.max(1, Number(options.limit) || 2000));
  if (!event || !isValidDayKey(fromKey) || !isValidDayKey(toKey)) return [];
  if (fromKey > toKey) return [];
  const until = event.recurrence?.until;
  const endKey = until && until < toKey ? until : toKey;
  const startKey = fromKey < event.startDate ? event.startDate : fromKey;
  if (startKey > endKey) return [];
  const occurrences = [];
  for (const dayKey of rangeDays(startKey, endKey)) {
    if (eventOccursOn(event, dayKey)) {
      occurrences.push(makeOccurrence(event, dayKey));
      if (occurrences.length >= limit) break;
    }
  }
  return occurrences;
}

export function occurrencesForDay(events, dayKey) {
  const out = [];
  for (const event of events || []) {
    if (eventOccursOn(event, dayKey)) out.push(makeOccurrence(event, dayKey));
  }
  return out.sort((a, b) => a.startMs - b.startMs || a.title.localeCompare(b.title, 'ru'));
}

export function nextOccurrences(events, fromMs, toMs, options = {}) {
  const limit = Math.max(1, Number(options.limit) || 50);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs <= fromMs) return [];
  const fromKey = toDayKey(fromMs);
  const toKey = toDayKey(toMs);
  const out = [];
  for (const event of events || []) {
    for (const occurrence of expandOccurrences(event, fromKey, toKey, { limit: limit + 1 })) {
      if (occurrence.startMs >= fromMs && occurrence.startMs < toMs) out.push(occurrence);
    }
  }
  return out.sort((a, b) => a.startMs - b.startMs).slice(0, limit);
}

export function reminderCandidates(events, fromMs, toMs) {
  const occurrences = nextOccurrences(events, fromMs - 1440 * MINUTE, toMs + 1440 * MINUTE, { limit: 500 });
  const out = [];
  for (const occurrence of occurrences) {
    const fireAt = occurrence.startMs - (Number(occurrence.reminderMin) || 0) * MINUTE;
    if (fireAt >= fromMs && fireAt < toMs) out.push({ ...occurrence, fireAt });
  }
  return out;
}

export function describeRecurrence(event) {
  const recurrence = event?.recurrence || { freq: 'none' };
  const interval = Math.max(1, Number(recurrence.interval) || 1);
  let base = 'Один раз';
  if (recurrence.freq === 'daily') {
    base = interval === 1 ? 'Каждый день' : `Каждые ${interval} ${pluralRu(interval, 'день', 'дня', 'дней')}`;
  } else if (recurrence.freq === 'weekly') {
    const weekdays = recurrence.weekdays || [];
    const names = weekdays.map((day) => ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'][day - 1]).join(', ');
    base = interval === 1 ? 'Каждую неделю' : `Каждые ${interval} ${pluralRu(interval, 'неделю', 'недели', 'недель')}`;
    if (names) base += `: ${names}`;
  } else if (recurrence.freq === 'monthly') {
    base = interval === 1 ? 'Каждый месяц' : `Каждые ${interval} ${pluralRu(interval, 'месяц', 'месяца', 'месяцев')}`;
  }
  if (recurrence.until) base += `, до ${formatDayShort(recurrence.until)}`;
  return base;
}

export function describeReminder(minutes) {
  const value = Math.max(0, Number(minutes) || 0);
  if (value === 0) return 'В момент начала';
  if (value === 60) return 'За 1 час';
  if (value === 120) return 'За 2 часа';
  return `За ${value} ${pluralRu(value, 'минуту', 'минуты', 'минут')}`;
}

export function eventEndTime(event) {
  const start = clockToMs(event.startDate, event.startTime);
  const end = start + eventDurationMs(event);
  return { start, end };
}

export function validateReminderRange(minutes) {
  return Number.isFinite(Number(minutes)) && Number(minutes) >= 0 && Number(minutes) <= 1440;
}

export function maxEventDurationMs() {
  return MAX_ENTRY_MS;
}
