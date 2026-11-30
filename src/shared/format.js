import { MONTHS_GENITIVE, MONTHS_SHORT, formatTime } from './date.js';

export function pluralRu(count, one, few, many) {
  const abs = Math.abs(Math.trunc(count)) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

export function durationParts(ms) {
  const totalMinutes = Math.max(0, Math.round((Number(ms) || 0) / 60_000));
  return {
    hours: Math.floor(totalMinutes / 60),
    minutes: totalMinutes % 60,
    totalMinutes
  };
}

export function formatDuration(ms, options = {}) {
  const { empty = '0 мин', short = false } = options;
  const value = Number(ms);
  if (!Number.isFinite(value) || value <= 0) return empty;
  if (value < 30_000) return '< 1 мин';
  const { hours, minutes } = durationParts(value);
  if (hours === 0) return short ? `${minutes}м` : `${minutes} мин`;
  if (minutes === 0) return short ? `${hours}ч` : `${hours} ч`;
  return short ? `${hours}ч ${minutes}м` : `${hours} ч ${minutes} мин`;
}

export function formatDurationCompact(ms) {
  return formatDuration(ms, { short: true });
}

export function formatTimer(ms) {
  const totalSeconds = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) return `${hours}:${mm}:${ss}`;
  return `${mm}:${ss}`;
}

export function formatMinutes(minutes) {
  return formatDuration(Math.max(0, Number(minutes) || 0) * 60_000);
}

export function formatPercent(part, total, digits = 0) {
  if (!total || total <= 0) return '0%';
  const value = (part / total) * 100;
  const rounded = Number(value.toFixed(digits));
  return `${rounded}%`;
}

export function formatPercentValue(part, total) {
  if (!total || total <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

export function formatTimeRange(startMs, endMs) {
  return `${formatTime(startMs)}–${formatTime(endMs)}`;
}

export function formatShortDate(key) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || '');
  if (!match) return '';
  const month = Number(match[2]) - 1;
  return `${Number(match[3])} ${MONTHS_SHORT[month]}`;
}

export function formatMonthDay(key) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || '');
  if (!match) return '';
  return `${Number(match[3])} ${MONTHS_GENITIVE[Number(match[2]) - 1]}`;
}

export function formatNumber(value) {
  return new Intl.NumberFormat('ru-RU').format(Number(value) || 0);
}

export function truncate(value, maxLength = 120) {
  const text = String(value ?? '');
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

const ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ESCAPE_MAP[char]);
}

export function escapeHtml(value) {
  return esc(value);
}

export function formatCount(count, one, few, many) {
  return `${count} ${pluralRu(count, one, few, many)}`;
}

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} Б`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} КБ`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} МБ`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(1)} ГБ`;
}

export function formatRelativeDelta(current, previous) {
  if (!previous || previous <= 0) {
    return { direction: 'none', percent: 0, label: 'нет данных для сравнения' };
  }
  const percent = Math.round(((current - previous) / previous) * 100);
  if (percent === 0) return { direction: 'flat', percent: 0, label: 'как на прошлой неделе' };
  return {
    direction: percent > 0 ? 'up' : 'down',
    percent: Math.abs(percent),
    label: percent > 0 ? `+${percent}%` : `−${Math.abs(percent)}%`
  };
}

export function wrapText(value, maxLine = 38) {
  const words = String(value ?? '').split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (`${current} ${word}`.length <= maxLine) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}
