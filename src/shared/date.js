import { RE_DAY_KEY } from './constants.js';

const DAY_MS = 86_400_000;

export const MONTHS_GENITIVE = Object.freeze([
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'
]);
export const MONTHS_NOMINATIVE = Object.freeze([
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
]);
export const MONTHS_SHORT = Object.freeze([
  'янв', 'фев', 'мар', 'апр', 'май', 'июн',
  'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'
]);
export const WEEKDAYS_LONG = Object.freeze([
  'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'
]);
export const WEEKDAYS_SHORT = Object.freeze(['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']);

export function pad2(value) {
  return String(value).padStart(2, '0');
}

export function toDayKey(input = new Date()) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function dayParts(key) {
  if (typeof key !== 'string' || !RE_DAY_KEY.test(key)) return null;
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(5, 7));
  const day = Number(key.slice(8, 10));
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return { year, month, day };
}

export function isValidDayKey(key) {
  return dayParts(key) !== null;
}

export function makeDayKey(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function parseDayKey(key) {
  const parts = dayParts(key);
  if (!parts) return null;
  return new Date(parts.year, parts.month - 1, parts.day, 0, 0, 0, 0);
}

export function todayKey(now = Date.now()) {
  return toDayKey(now);
}

export function addDays(key, delta) {
  const parts = dayParts(key);
  if (!parts) return key;
  const date = new Date(parts.year, parts.month - 1, parts.day, 12, 0, 0, 0);
  date.setDate(date.getDate() + Number(delta || 0));
  return toDayKey(date);
}

export function addMonths(key, delta) {
  const parts = dayParts(key);
  if (!parts) return key;
  const target = new Date(parts.year, parts.month - 1 + Number(delta || 0), 1, 12, 0, 0, 0);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(parts.day, lastDay));
  return toDayKey(target);
}

export function startOfDayMs(key) {
  const parts = dayParts(key);
  if (!parts) return NaN;
  return new Date(parts.year, parts.month - 1, parts.day, 0, 0, 0, 0).getTime();
}

export function endOfDayMs(key) {
  const next = addDays(key, 1);
  return startOfDayMs(next);
}

export function diffCalendarDays(fromKey, toKey) {
  const a = dayParts(fromKey);
  const b = dayParts(toKey);
  if (!a || !b) return NaN;
  const aUtc = Date.UTC(a.year, a.month - 1, a.day);
  const bUtc = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((bUtc - aUtc) / DAY_MS);
}

export function weekdayIndex(key) {
  const parts = dayParts(key);
  if (!parts) return 0;
  return (new Date(parts.year, parts.month - 1, parts.day, 12).getDay() + 6) % 7;
}

export function weekdayIso(key) {
  return weekdayIndex(key) + 1;
}

export function startOfWeek(key) {
  return addDays(key, -weekdayIndex(key));
}

export function endOfWeek(key) {
  return addDays(startOfWeek(key), 6);
}

export function weekKeys(key) {
  const start = startOfWeek(key);
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

export function monthStart(key) {
  const parts = dayParts(key);
  if (!parts) return key;
  return makeDayKey(parts.year, parts.month, 1);
}

export function monthEnd(key) {
  const parts = dayParts(key);
  if (!parts) return key;
  const last = new Date(parts.year, parts.month, 0).getDate();
  return makeDayKey(parts.year, parts.month, last);
}

export function rangeDays(fromKey, toKey) {
  if (!isValidDayKey(fromKey) || !isValidDayKey(toKey)) return [];
  const out = [];
  let cursor = fromKey;
  let guard = 0;
  while (cursor <= toKey && guard < 3700) {
    out.push(cursor);
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return out;
}

export function formatTime(ms) {
  if (!Number.isFinite(ms)) return '';
  const date = new Date(ms);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatTimeShort(ms) {
  if (!Number.isFinite(ms)) return '';
  const date = new Date(ms);
  return `${date.getHours()}:${pad2(date.getMinutes())}`;
}

export function formatClockTime(hours, minutes) {
  return `${pad2(hours)}:${pad2(minutes)}`;
}

export function parseClock(value) {
  if (typeof value !== 'string') return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!match) return null;
  return { hours: Number(match[1]), minutes: Number(match[2]) };
}

export function clockToMs(key, clock) {
  const parts = dayParts(key);
  const time = parseClock(clock);
  if (!parts || !time) return NaN;
  return new Date(parts.year, parts.month - 1, parts.day, time.hours, time.minutes, 0, 0).getTime();
}

export function msToClock(ms) {
  if (!Number.isFinite(ms)) return '00:00';
  const date = new Date(ms);
  return formatClockTime(date.getHours(), date.getMinutes());
}

export function minutesOfDay(ms) {
  if (!Number.isFinite(ms)) return 0;
  const date = new Date(ms);
  return date.getHours() * 60 + date.getMinutes();
}

export function isSameDay(ms, key) {
  return toDayKey(ms) === key;
}

export function isToday(key, now = Date.now()) {
  return todayKey(now) === key;
}

export function formatDayLong(key) {
  const parts = dayParts(key);
  if (!parts) return '';
  return `${parts.day} ${MONTHS_GENITIVE[parts.month - 1]} ${parts.year}`;
}

export function formatDayShort(key) {
  const parts = dayParts(key);
  if (!parts) return '';
  return `${parts.day} ${MONTHS_SHORT[parts.month - 1]}`;
}

export function formatDateNumeric(key) {
  const parts = dayParts(key);
  if (!parts) return '';
  return `${pad2(parts.day)}.${pad2(parts.month)}.${parts.year}`;
}

export function formatMonthYear(key) {
  const parts = dayParts(key);
  if (!parts) return '';
  return `${MONTHS_NOMINATIVE[parts.month - 1]} ${parts.year}`;
}

export function formatWeekdayLong(key) {
  return WEEKDAYS_LONG[weekdayIndex(key)];
}

export function formatWeekdayShort(key) {
  return WEEKDAYS_SHORT[weekdayIndex(key)];
}

export function formatWeekdayGenitive(key) {
  const forms = ['понедельника', 'вторника', 'среды', 'четверга', 'пятницы', 'субботы', 'воскресенья'];
  return forms[weekdayIndex(key)];
}

export function formatWeekRange(startKey) {
  const endKey = addDays(startOfWeek(startKey), 6);
  const a = dayParts(startKey);
  const b = dayParts(endKey);
  if (!a || !b) return '';
  const start = startOfWeek(startKey);
  const end = endKey;
  const from = dayParts(start);
  const to = dayParts(end);
  if (from.year !== to.year) {
    return `${from.day} ${MONTHS_GENITIVE[from.month - 1]} ${from.year} – ${to.day} ${MONTHS_GENITIVE[to.month - 1]} ${to.year}`;
  }
  if (from.month !== to.month) {
    return `${from.day} ${MONTHS_GENITIVE[from.month - 1]} – ${to.day} ${MONTHS_GENITIVE[to.month - 1]} ${to.year}`;
  }
  return `${from.day}–${to.day} ${MONTHS_GENITIVE[from.month - 1]} ${from.year}`;
}

export function formatDateRange(fromKey, toKey) {
  if (fromKey === toKey) return formatDayLong(fromKey);
  const a = dayParts(fromKey);
  const b = dayParts(toKey);
  if (!a || !b) return '';
  if (a.year === b.year && a.month === b.month) {
    return `${a.day}–${b.day} ${MONTHS_GENITIVE[a.month - 1]} ${a.year}`;
  }
  if (a.year === b.year) {
    return `${a.day} ${MONTHS_GENITIVE[a.month - 1]} – ${b.day} ${MONTHS_GENITIVE[b.month - 1]} ${a.year}`;
  }
  return `${a.day} ${MONTHS_GENITIVE[a.month - 1]} ${a.year} – ${b.day} ${MONTHS_GENITIVE[b.month - 1]} ${b.year}`;
}

export function humanDay(key, now = Date.now()) {
  const today = todayKey(now);
  if (key === today) return 'Сегодня';
  if (key === addDays(today, -1)) return 'Вчера';
  if (key === addDays(today, 1)) return 'Завтра';
  return formatDayShort(key);
}

export function formatFullDay(key) {
  return `${formatWeekdayLong(key)}, ${formatDayLong(key)}`;
}

export function capitalize(value) {
  if (!value) return '';
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function isSameMonth(a, b) {
  const pa = dayParts(a);
  const pb = dayParts(b);
  return Boolean(pa && pb && pa.year === pb.year && pa.month === pb.month);
}

export function minutesBetween(startMs, endMs) {
  return Math.max(0, Math.round((endMs - startMs) / 60_000));
}

export function nextMonthGridStart(key) {
  const start = monthStart(key);
  return startOfWeek(start);
}

export function offsetDays(key, delta) {
  return addDays(key, delta);
}
