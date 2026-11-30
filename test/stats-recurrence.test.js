import test from 'node:test';
import assert from 'node:assert/strict';
import {
  endOfDayMs,
  startOfDayMs,
  toDayKey
} from '../src/shared/date.js';
import { cloneDefaultCategories } from '../src/shared/categories.js';
import { computeSummary, categorySegments, buildDayInsight } from '../src/shared/stats.js';
import {
  eventOccursOn,
  expandOccurrences,
  normalizeEvent,
  occurrencesForDay,
  reminderCandidates
} from '../src/shared/recurrence.js';

const categories = cloneDefaultCategories();
const day = '2026-11-29';
const dayStart = startOfDayMs(day);
const at = (hour, minute = 0, dayKey = day) => {
  const [year, month, date] = dayKey.split('-').map(Number);
  return new Date(year, month - 1, date, hour, minute, 0, 0).getTime();
};
const entry = (start, end, title, categoryId, extra = {}) => ({
  id: `${title}-${start}`,
  title,
  categoryId,
  start,
  end,
  source: 'auto',
  app: extra.app || null,
  note: '',
  createdAt: start,
  updatedAt: end
});

test('summary clips to range and splits by day and hour', () => {
  const entries = [
    entry(at(9), at(10), 'Разработка', 'dev'),
    entry(at(10), at(10, 30), 'Почта', 'mail'),
    entry(at(10, 30), at(11), 'Telegram', 'distraction'),
    entry(at(23, 30), at(0, 30, '2026-11-30'), 'Ночная работа', 'dev')
  ];
  const summary = computeSummary(entries, {
    categories,
    now: at(12, 0, '2026-11-30'),
    fromMs: dayStart,
    toMs: endOfDayMs(day)
  });
  assert.equal(summary.totalMs, 150 * 60_000);
  assert.equal(summary.count, 4);
  assert.equal(summary.byCategory.find((item) => item.id === 'dev').ms, 90 * 60_000);
  assert.equal(summary.byCategory.find((item) => item.id === 'mail').ms, 30 * 60_000);
  assert.equal(summary.distractions.count, 1);
  assert.equal(summary.distractions.ms, 30 * 60_000);
  assert.equal(summary.byDay.length, 1);
  assert.equal(summary.byDay[0].key, day);
  assert.equal(summary.byHour[9], 60 * 60_000);
  assert.equal(summary.byHour[10], 60 * 60_000);
  assert.equal(summary.byHour[23], 30 * 60_000);
  assert.equal(summary.focus.ms, 90 * 60_000);
  assert.equal(summary.focus.title, 'Разработка');
  assert.equal(summary.switches, 3);
  const segments = categorySegments(summary);
  const percentTotal = segments.reduce((sum, item) => sum + item.percent, 0);
  assert.ok(Math.abs(percentTotal - 100) < 0.001);
});

test('summary handles empty data and missing categories', () => {
  const empty = computeSummary([], {
    categories,
    now: Date.now(),
    fromMs: dayStart,
    toMs: endOfDayMs(day)
  });
  assert.equal(empty.totalMs, 0);
  assert.equal(empty.byDay.length, 1);
  assert.equal(empty.byCategory.length, 0);
  assert.match(buildDayInsight(empty), /Пока нет записей/);
  const unknown = computeSummary([
    { ...entry(at(9), at(10), 'Без категории', 'deleted'), categoryId: 'deleted' }
  ], {
    categories,
    now: at(12),
    fromMs: dayStart,
    toMs: endOfDayMs(day)
  });
  assert.equal(unknown.totalMs, 60 * 60_000);
  assert.equal(unknown.byCategory[0].name, 'Без категории');
});

test('summary splits an entry across midnight', () => {
  const entries = [entry(at(23, 30), at(0, 30, '2026-11-30'), 'Поздняя работа', 'dev')];
  const summary = computeSummary(entries, {
    categories,
    now: at(2, 0, '2026-11-30'),
    fromMs: startOfDayMs('2026-11-29'),
    toMs: endOfDayMs('2026-11-30')
  });
  assert.equal(summary.byDay.length, 2);
  assert.equal(summary.byDay[0].totalMs, 30 * 60_000);
  assert.equal(summary.byDay[1].totalMs, 30 * 60_000);
  assert.equal(summary.byHour[0], 30 * 60_000);
  assert.equal(summary.byHour[23], 30 * 60_000);
});

const baseEvent = (overrides = {}) => normalizeEvent({
  title: 'Встреча',
  categoryId: 'meetings',
  startDate: '2026-11-23',
  startTime: '10:00',
  durationMin: 45,
  reminderMin: 10,
  recurrence: { freq: 'weekly', interval: 1, weekdays: [1], until: null },
  ...overrides
}, { categories, now: 1_800_000_000_000 });

test('weekly recurrence respects weekdays and intervals', () => {
  const event = baseEvent();
  assert.equal(eventOccursOn(event, '2026-11-23'), true);
  assert.equal(eventOccursOn(event, '2026-11-24'), false);
  assert.equal(eventOccursOn(event, '2026-11-30'), true);
  const biweekly = baseEvent({ recurrence: { freq: 'weekly', interval: 2, weekdays: [1], until: null } });
  assert.equal(eventOccursOn(biweekly, '2026-11-23'), true);
  assert.equal(eventOccursOn(biweekly, '2026-11-30'), false);
  assert.equal(eventOccursOn(biweekly, '2026-12-07'), true);
});

test('daily, monthly and until rules', () => {
  const daily = baseEvent({ recurrence: { freq: 'daily', interval: 2, weekdays: [], until: '2026-11-29' } });
  assert.equal(eventOccursOn(daily, '2026-11-25'), true);
  assert.equal(eventOccursOn(daily, '2026-11-26'), false);
  assert.equal(eventOccursOn(daily, '2026-11-29'), true);
  assert.equal(eventOccursOn(daily, '2026-12-01'), false);
  const monthly = baseEvent({ startDate: '2026-01-31', recurrence: { freq: 'monthly', interval: 1, weekdays: [], until: null } });
  assert.equal(eventOccursOn(monthly, '2026-02-28'), false);
  assert.equal(eventOccursOn(monthly, '2026-03-31'), true);
});

test('expandOccurrences and reminders', () => {
  const event = baseEvent();
  const occurrences = expandOccurrences(event, '2026-11-20', '2026-12-10');
  assert.equal(occurrences.length, 3);
  const list = occurrencesForDay([event], '2026-11-30');
  assert.equal(list.length, 1);
  assert.equal(list[0].title, 'Встреча');
  const fireFrom = list[0].startMs - 10 * 60_000;
  const reminders = reminderCandidates([event], fireFrom, fireFrom + 60_000);
  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].fireAt, fireFrom);
});

test('event normalization rejects bad data', () => {
  assert.throws(() => baseEvent({ title: '   ' }), /название/i);
  assert.throws(() => baseEvent({ startDate: '2026-02-30' }), /дату/i);
  assert.throws(() => baseEvent({ durationMin: 1 }), /Длительность/i);
  assert.throws(() => baseEvent({ recurrence: { freq: 'daily', interval: 1, weekdays: [], until: '2026-01-01' } }), /раньше/i);
});
