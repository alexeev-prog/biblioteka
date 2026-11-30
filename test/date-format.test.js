import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  addMonths,
  clockToMs,
  diffCalendarDays,
  endOfDayMs,
  formatDateRange,
  formatDayLong,
  formatFullDay,
  formatMonthYear,
  formatTime,
  formatWeekRange,
  formatWeekdayLong,
  isValidDayKey,
  makeDayKey,
  monthEnd,
  monthStart,
  rangeDays,
  startOfDayMs,
  startOfWeek,
  toDayKey,
  weekdayIndex
} from '../src/shared/date.js';
import {
  durationParts,
  esc,
  formatCount,
  formatDuration,
  formatPercent,
  formatRelativeDelta,
  formatTimer,
  pluralRu,
  truncate
} from '../src/shared/format.js';

test('day keys and local dates', () => {
  assert.equal(toDayKey(new Date(2026, 10, 29, 23, 59)), '2026-11-29');
  assert.equal(isValidDayKey('2026-11-29'), true);
  assert.equal(isValidDayKey('2026-02-30'), false);
  assert.equal(isValidDayKey('29.11.2026'), false);
  assert.match(makeDayKey(2026, 2, 3), /^2026-02-03$/);
  assert.equal(startOfDayMs('2026-11-29') < endOfDayMs('2026-11-29'), true);
  assert.equal(formatTime(startOfDayMs('2026-11-29')), '00:00');
});

test('month and day arithmetic is calendar safe', () => {
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addMonths('2024-01-31', 1), '2024-02-29');
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2026-12-15', 1), '2027-01-15');
  assert.equal(diffCalendarDays('2026-11-23', '2026-11-29'), 6);
  assert.equal(monthStart('2026-11-29'), '2026-11-01');
  assert.equal(monthEnd('2026-11-29'), '2026-11-30');
});

test('weeks start on Monday', () => {
  assert.equal(weekdayIndex('2026-11-23'), 0);
  assert.equal(weekdayIndex('2026-11-29'), 6);
  assert.equal(startOfWeek('2026-11-29'), '2026-11-23');
  assert.deepEqual(rangeDays('2026-11-23', '2026-11-29').length, 7);
});

test('Russian date formatting', () => {
  assert.equal(formatDayLong('2026-11-29'), '29 ноября 2026');
  assert.equal(formatWeekdayLong('2026-11-29'), 'Воскресенье');
  assert.equal(formatWeekRange('2026-11-29'), '23–29 ноября 2026');
  assert.equal(formatWeekRange('2026-12-01'), '30 ноября – 6 декабря 2026');
  assert.equal(formatDateRange('2026-11-23', '2026-11-29'), '23–29 ноября 2026');
  assert.equal(formatDateRange('2026-12-30', '2027-01-02'), '30 декабря 2026 – 2 января 2027');
  assert.equal(formatMonthYear('2026-11-29'), 'Ноябрь 2026');
  assert.equal(formatFullDay('2026-11-29'), 'Воскресенье, 29 ноября 2026');
});

test('clock conversion', () => {
  const ms = clockToMs('2026-11-29', '09:45');
  assert.equal(formatTime(ms), '09:45');
  const unknown = clockToMs('2026-11-29', '25:00');
  assert.equal(Number.isNaN(unknown), true);
});

test('duration formatting', () => {
  assert.equal(formatDuration(5 * 3_600_000 + 56 * 60_000), '5 ч 56 мин');
  assert.equal(formatDuration(3_600_000), '1 ч');
  assert.equal(formatDuration(42 * 60_000), '42 мин');
  assert.equal(formatDuration(20_000), '< 1 мин');
  assert.equal(formatDuration(0), '0 мин');
  assert.equal(formatDuration(90_000), '2 мин');
  assert.equal(formatTimer(65_000), '01:05');
  assert.equal(formatTimer(3_665_000), '1:01:05');
  assert.deepEqual(pluralRu(1, 'минута', 'минуты', 'минут'), 'минута');
  assert.equal(pluralRu(2, 'минута', 'минуты', 'минут'), 'минуты');
  assert.equal(pluralRu(11, 'минута', 'минуты', 'минут'), 'минут');
  assert.deepEqual(durationParts(3_600_000), { hours: 1, minutes: 0, totalMinutes: 60 });
  assert.equal(formatCount(2, 'запись', 'записи', 'записей'), '2 записи');
});

test('percent, deltas and escaping', () => {
  assert.equal(formatPercent(1, 4), '25%');
  assert.equal(formatPercent(0, 0), '0%');
  const delta = formatRelativeDelta(120, 100);
  assert.equal(delta.direction, 'up');
  assert.equal(delta.label, '+20%');
  assert.equal(formatRelativeDelta(80, 0).direction, 'none');
  assert.equal(esc('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
  assert.equal(truncate('abcdefghij', 5), 'abcd…');
});
