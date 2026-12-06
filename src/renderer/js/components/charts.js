import { formatDayShort, formatDayLong, formatWeekdayShort, formatTime } from '../../../shared/date.js';
import { esc, formatDuration, formatPercent } from '../dom.js';
import { categoryClass, categoryHex } from '../dom.js';

export function chartLegend(byCategory, total, options = {}) {
  const items = (byCategory || []).filter((item) => item.ms > 0);
  if (!items.length) return '';
  return `<ul class="chart-legend ${options.className || ''}">${items.map((item) => `
    <li>
      <span class="dot ${categoryClass(item.color)}"></span>
      <span class="chart-legend__name">${esc(item.name)}</span>
      <span class="chart-legend__value">${formatDuration(item.ms)}</span>
      ${options.percent ? `<span class="chart-legend__percent">${formatPercent(item.ms, total)}</span>` : ''}
    </li>`).join('')}</ul>`;
}

export function columnChart(days, options = {}) {
  const list = Array.isArray(days) ? days : [];
  const totals = list.map((day) => day.totalMs || 0);
  const max = Math.max(60 * 60 * 1000, ...totals);
  const labelEvery = list.length <= 8 ? 1 : list.length <= 31 ? 5 : 15;
  const formatAxis = (ms) => {
    if (ms <= 0) return '0';
    const hours = ms / 3_600_000;
    return hours >= 1 ? `${Math.round(hours * 10) / 10} ч` : `${Math.round(ms / 60000)} мин`;
  };
  const grid = [1, 0.75, 0.5, 0.25, 0].map((ratio) => `
    <div class="chart-gridline" style="bottom:${ratio * 100}%"><span>${formatAxis(max * ratio)}</span></div>`).join('');
  const columns = list.map((day, index) => {
    const total = day.totalMs || 0;
    const height = total > 0 ? Math.max(2, (total / max) * 100) : 0;
    const showLabel = index % labelEvery === 0 || index === list.length - 1;
    const segments = (day.byCategory || []).filter((item) => item.ms > 0).map((item) => (
      `<span class="${categoryClass(item.color)}" style="height:${Math.max(1, (item.ms / total) * 100).toFixed(2)}%" title="${esc(item.name)} · ${formatDuration(item.ms)}"></span>`
    )).join('');
    return `<div class="chart-col ${total === 0 ? 'is-empty' : ''}" title="${esc(formatDayLong(day.key))}: ${formatDuration(total)}">
      <div class="chart-col__track"><div class="chart-col__bar" style="height:${height}%">${segments}</div></div>
      <span class="chart-col__label">${showLabel ? esc(list.length <= 8 ? formatWeekdayShort(day.key) : formatDayShort(day.key)) : ''}</span>
    </div>`;
  }).join('');
  return `<div class="column-chart ${options.className || ''}">
    <div class="column-chart__plot">
      <div class="column-chart__grid">${grid}</div>
      <div class="column-chart__cols">${columns || '<div class="chart-empty">Нет данных</div>'}</div>
    </div>
  </div>`;
}

export function donutChart(byCategory, total, options = {}) {
  const size = Number(options.size) || 172;
  const stroke = Number(options.stroke) || 17;
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  const items = (byCategory || []).filter((item) => item.ms > 0);
  let offset = 0;
  const arcs = items.map((item) => {
    const share = total ? item.ms / total : 0;
    const length = Math.max(0, share * circumference - 2.5);
    const arc = `<circle cx="80" cy="80" r="${radius}" fill="none" stroke="${categoryHex(item.color)}" stroke-width="${stroke}" stroke-dasharray="${length.toFixed(2)} ${(circumference - length).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" stroke-linecap="butt"><title>${esc(item.name)} · ${formatDuration(item.ms)}</title></circle>`;
    offset += share * circumference;
    return arc;
  }).join('');
  return `<div class="donut" style="--donut-size:${size}px">
    <svg viewBox="0 0 160 160" width="${size}" height="${size}" role="img" aria-label="Распределение по категориям">
      <circle cx="80" cy="80" r="${radius}" fill="none" stroke="var(--surface-3)" stroke-width="${stroke}"></circle>
      <g transform="rotate(-90 80 80)">${arcs}</g>
    </svg>
    <div class="donut__center">
      <strong>${formatDuration(total)}</strong>
      <span>всего</span>
    </div>
  </div>`;
}

export function hourBars(byHour, options = {}) {
  const values = Array.isArray(byHour) ? byHour : [];
  const max = Math.max(1, ...values);
  const peak = values.reduce((best, value, index) => (value > values[best] ? index : best), 0);
  const columns = values.map((value, hour) => {
    const height = value > 0 ? Math.max(2, (value / max) * 100) : 1;
    return `<div class="hour-col ${hour === peak && value > 0 ? 'is-peak' : ''} ${value === 0 ? 'is-empty' : ''}" title="${String(hour).padStart(2, '0')}:00 — ${formatDuration(value)}">
      <div class="hour-col__track"><span style="height:${height}%"></span></div>
      <span class="hour-col__label">${hour % 6 === 0 ? String(hour).padStart(2, '0') : ''}</span>
    </div>`;
  }).join('');
  return `<div class="hour-chart ${options.className || ''}">${columns}</div>`;
}

export function horizontalBars(items, options = {}) {
  const list = (items || []).filter((item) => item.ms > 0).slice(0, options.limit || 6);
  if (!list.length) return '<p class="muted small">Пока нет данных.</p>';
  const max = Math.max(...list.map((item) => item.ms), 1);
  return `<div class="hbars">${list.map((item) => `
    <div class="hbar">
      <div class="hbar__head"><span class="hbar__name">${esc(item.name)}</span><span class="hbar__value">${formatDuration(item.ms)}</span></div>
      <div class="hbar__track"><span class="${categoryClass(item.color || 'slate')}" style="width:${Math.max(2, (item.ms / max) * 100)}%"></span></div>
    </div>`).join('')}</div>`;
}

export function weeklyStack(days, options = {}) {
  const list = days || [];
  const max = Math.max(1, ...list.map((day) => day.totalMs || 0));
  return `<div class="week-bars">${list.map((day) => {
    const width = day.totalMs ? Math.max(3, (day.totalMs / max) * 100) : 0;
    const segments = (day.byCategory || []).filter((item) => item.ms > 0).map((item) => (
      `<span class="${categoryClass(item.color)}" style="flex:${Math.max(1, item.ms)} 1 0"></span>`
    )).join('');
    return `<div class="week-bars__row">
      <span class="week-bars__day">${esc(formatWeekdayShort(day.key))}</span>
      <div class="week-bars__track"><div class="week-bars__bar" style="width:${width}%">${segments}</div></div>
      <span class="week-bars__value">${day.totalMs ? formatDuration(day.totalMs) : '—'}</span>
    </div>`;
  }).join('')}</div>`;
}

export function timeAxisLabel(ms) {
  return formatTime(ms);
}

export function yearHeatmap(days, options = {}) {
  const list = (days || []).filter((day) => day && typeof day === 'object');
  const byKey = new Map(list.map((day) => [day.key, day]));
  const year = Number(options.year) || new Date().getFullYear();
  const monthLabels = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
  const start = new Date(Date.UTC(year, 0, 1));
  const startDow = start.getUTCDay();
  const cells = [];
  const weeks = [];
  const dayCursor = new Date(start);
  const end = new Date(Date.UTC(year + 1, 0, 1));
  dayCursor.setUTCDate(dayCursor.getUTCDate() - startDow);
  let week = [];
  let firstWeekWithData = Infinity;
  let lastWeekWithData = -Infinity;
  let total = 0;
  const counts = [];
  while (dayCursor < end) {
    const key = `${dayCursor.getUTCFullYear()}-${String(dayCursor.getUTCMonth() + 1).padStart(2, '0')}-${String(dayCursor.getUTCDate()).padStart(2, '0')}`;
    const day = byKey.get(key);
    const ms = day?.totalMs || 0;
    total += ms;
    counts.push(ms);
    if (ms > 0) {
      const weekIndex = Math.floor((dayCursor.getTime() - start.getTime()) / (7 * 24 * 3600_000));
      if (weekIndex < firstWeekWithData) firstWeekWithData = weekIndex;
      if (weekIndex > lastWeekWithData) lastWeekWithData = weekIndex;
    }
    week.push({ key, ms });
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
    dayCursor.setUTCDate(dayCursor.getUTCDate() + 1);
  }
  if (week.length) weeks.push(week);
  const max = Math.max(1, ...counts);
  const levelFor = (ms) => (ms <= 0 ? 0 : Math.min(4, 1 + Math.ceil((ms / max) * 3)));
  const renderWeek = (weekItems, weekIndex) => `<div class="heat-week">${weekItems.map((item) => `
    <span class="heat-cell level-${levelFor(item.ms)}" title="${esc(formatDayLong(item.key))}: ${item.ms ? formatDuration(item.ms) : 'нет записей'}"></span>`).join('')}</div>`.trim();
  const rendered = weeks.map((weekItems, weekIndex) => {
    if (weekIndex < firstWeekWithData - 1 || weekIndex > lastWeekWithData + 1) return '';
    return renderWeek(weekItems, weekIndex);
  }).join('');
  const monthMarks = [];
  let currentMonth = -1;
  weeks.forEach((weekItems, weekIndex) => {
    const first = weekItems[0];
    if (!first) return;
    const month = Number(first.key.slice(5, 7)) - 1;
    if (month !== currentMonth && weekIndex >= firstWeekWithData - 1 && weekIndex <= lastWeekWithData + 1) {
      currentMonth = month;
      monthMarks.push(`<span class="heat-month" style="left:${weekIndex * 13}px">${monthLabels[month]}</span>`);
    }
  });
  const activeDays = counts.filter((value) => value > 0).length;
  return `<div class="year-heatmap ${options.className || ''}">
    <div class="year-heatmap__months">${monthMarks.join('')}</div>
    <div class="year-heatmap__grid">${rendered}</div>
    <div class="year-heatmap__footer">
      <span>${activeDays} ${formatCount(activeDays, 'активный день', 'активных дня', 'активных дней')} · ${formatDuration(total)}</span>
      <span class="pulse-legend"><span>меньше</span><i class="level-1"></i><i class="level-2"></i><i class="level-3"></i><i class="level-4"></i><span>больше</span></span>
    </div>
  </div>`;
}

function formatCount(value, one, few, many) {
  const mod10 = value % 10;
  const mod100 = value % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}
