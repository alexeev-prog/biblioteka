import {
  endOfDayMs,
  formatDateNumeric,
  formatDateRange,
  formatDayLong,
  formatTime,
  formatWeekdayLong,
  startOfDayMs,
  toDayKey
} from './date.js';
import {
  esc,
  formatDuration,
  formatPercent,
  formatPercentValue
} from './format.js';
import { CATEGORY_COLORS, categoryMap } from './categories.js';
import { computeSummary } from './stats.js';
import { describeRecurrence, expandOccurrences } from './recurrence.js';

export const REPORT_APP = 'biblioteka';

// The UI uses the magic value "all" for "no project filter"; reports must not
// compare entry.projectId against it (that used to produce empty exports).
export function normalizeProjectFilter(projectId) {
  if (typeof projectId !== 'string') return '';
  const value = projectId.trim();
  if (!value || value === 'all') return '';
  return value;
}

export function colorHex(color) {
  return CATEGORY_COLORS[color]?.hex || CATEGORY_COLORS.slate.hex;
}

export function buildReportContext({ entries, categories, projects = [], fromKey, toKey, now = Date.now(), projectId = '' }) {
  const summary = computeSummary(entries, {
    categories,
    projects,
    now,
    fromMs: startOfDayMs(fromKey),
    toMs: endOfDayMs(toKey)
  });
  const projectMap = new Map((projects || []).map((project) => [project.id, project]));
  const dayTotals = new Map(summary.byDay.map((day) => [day.key, day]));
  const grouped = new Map();
  for (const entry of summary.entries) {
    const key = toDayKey(entry.start);
    let group = grouped.get(key);
    if (!group) {
      group = { key, totalMs: 0, entries: [] };
      grouped.set(key, group);
    }
    group.entries.push(entry);
    group.totalMs += entry.end - entry.start;
  }
  const groups = [...grouped.values()].sort((a, b) => (a.key < b.key ? 1 : -1)).map((group) => ({
    ...group,
    dayTotal: dayTotals.get(group.key)?.totalMs || group.totalMs
  }));
  return {
    summary,
    groups,
    days: summary.byDay,
    categories,
    projects,
    projectMap,
    fromKey,
    toKey,
    projectId: projectId || '',
    period: formatDateRange(fromKey, toKey),
    generatedAt: now
  };
}

function projectNameForEntry(context, entry) {
  if (!entry.projectId) return '';
  return context.projectMap?.get(entry.projectId)?.name || '';
}

function entryCategory(context, entry) {
  return categoryMap(context.categories).get(entry.categoryId) || {
    name: 'Без категории',
    color: 'slate'
  };
}

function csvCell(value) {
  const text = String(value ?? '');
  if (/[;"\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function buildCsv(context) {
  const rows = [[
    'Дата', 'Начало', 'Окончание', 'Длительность, мин', 'Длительность',
    'Название', 'Категория', 'Проект', 'Приложение', 'Источник', 'Заметка'
  ]];
  const sourceLabels = { auto: 'Автоматически', manual: 'Вручную', import: 'Импорт' };
  for (const entry of context.summary.entries) {
    const category = entryCategory(context, entry);
    rows.push([
      formatDateNumeric(toDayKey(entry.start)),
      formatTime(entry.start),
      formatTime(entry.end),
      Math.round((entry.end - entry.start) / 60_000),
      formatDuration(entry.end - entry.start),
      entry.title,
      category.name,
      projectNameForEntry(context, entry),
      entry.app || '',
      sourceLabels[entry.source] || 'Вручную',
      entry.note || ''
    ]);
  }
  const body = rows.map((row) => row.map(csvCell).join(';')).join('\r\n');
  return `\uFEFF${body}\r\n`;
}

function mdCell(value) {
  return String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ')
    .trim();
}

function reportTimestamp(ms) {
  return `${formatDayLong(toDayKey(ms))}, ${formatTime(ms)}`;
}

export function buildMarkdownReport(context) {
  const { summary, groups, categories } = context;
  const catMap = categoryMap(categories);
  const lines = [];
  lines.push(`# Biblioteka — ${context.period}`);
  lines.push('');
  lines.push(`Сформировано ${reportTimestamp(context.generatedAt)}. Данные не покидали компьютер.`);
  lines.push('');
  lines.push('## Итоги');
  lines.push('');
  lines.push(`- Всего: **${formatDuration(summary.totalMs)}**`);
  lines.push(`- Записей: **${summary.count}**`);
  lines.push(`- Фокус без перерыва: **${formatDuration(summary.focus.ms)}**${summary.focus.title ? ` — ${mdCell(summary.focus.title)}` : ''}`);
  lines.push(`- Отвлечения: **${formatDuration(summary.distractions.ms)}** (${summary.distractions.count})`);
  lines.push(`- Активных дней: **${summary.activeDays}**`);
  if (summary.longestEntry) {
    lines.push(`- Самая длинная запись: **${formatDuration(summary.longestEntry.ms)}** — ${mdCell(summary.longestEntry.title)}`);
  }
  lines.push('');
  lines.push('## Категории');
  lines.push('');
  lines.push('| Категория | Время | Доля | Записей |');
  lines.push('| --- | ---: | ---: | ---: |');
  for (const item of summary.byCategory) {
    lines.push(`| ${mdCell(item.name)} | ${formatDuration(item.ms)} | ${formatPercent(item.ms, summary.totalMs)} | ${item.count} |`);
  }
  if (!summary.byCategory.length) lines.push('| Нет данных | 0 мин | 0% | 0 |');
  lines.push('');
  lines.push('## Дни');
  lines.push('');
  lines.push('| День | Всего | Главное |');
  lines.push('| --- | ---: | --- |');
  for (const day of [...summary.byDay].reverse()) {
    if (!day.totalMs) continue;
    const top = day.byCategory[0];
    lines.push(`| ${formatWeekdayLong(day.key)}, ${formatDayLong(day.key)} | ${formatDuration(day.totalMs)} | ${mdCell(top?.name || '—')} |`);
  }
  if (!summary.totalMs) lines.push('| — | 0 мин | — |');
  lines.push('');
  lines.push('## Записи');
  lines.push('');
  if (!groups.length) {
    lines.push('За выбранный период записей нет.');
    lines.push('');
  }
  for (const group of groups) {
    lines.push(`### ${formatWeekdayLong(group.key)}, ${formatDayLong(group.key)} — ${formatDuration(group.dayTotal)}`);
    lines.push('');
    for (const entry of group.entries) {
      const category = catMap.get(entry.categoryId);
      const project = projectNameForEntry(context, entry);
      const meta = [
        category?.name || 'Без категории',
        formatDuration(entry.end - entry.start),
        entry.app,
        project
      ].filter(Boolean).join(' · ');
      lines.push(`- **${formatTime(entry.start)}–${formatTime(entry.end)}** — ${mdCell(entry.title)} · ${mdCell(meta)}`);
      if (entry.note) {
        const note = entry.note.replace(/\r?\n/g, '  \n  ');
        lines.push(`  ${note}`);
      }
    }
    lines.push('');
  }
  return `${lines.join('\n')}\n`;
}

function htmlNote(note) {
  return esc(note).replace(/\r?\n/g, '<br>');
}

export function buildHtmlReport(context, options = {}) {
  const { summary, groups, categories } = context;
  const catMap = categoryMap(categories);
  const theme = options.theme === 'dark' ? 'dark' : options.theme === 'light' ? 'light' : 'light';
  const segments = summary.byCategory.map((item) => ({
    ...item,
    hex: colorHex(item.color),
    percent: formatPercentValue(item.ms, summary.totalMs)
  }));
  const maxDayMs = Math.max(1, ...summary.byDay.map((day) => day.totalMs));
  const categoryRows = summary.byCategory.map((item) => {
    const hex = colorHex(item.color);
    const width = summary.totalMs ? Math.max(1, (item.ms / summary.totalMs) * 100) : 0;
    return `<tr>
      <td><span class="dot" style="background:${hex}"></span>${esc(item.name)}</td>
      <td class="num">${formatDuration(item.ms)}</td>
      <td class="num">${formatPercent(item.ms, summary.totalMs)}</td>
      <td class="bar-cell"><span class="bar"><span style="width:${width.toFixed(1)}%;background:${hex}"></span></span></td>
    </tr>`;
  }).join('');
  const dayRows = summary.byDay.map((day) => {
    if (!day.totalMs) return '';
    const top = day.byCategory[0];
    return `<div class="day-row">
      <div class="day-name">${esc(formatDayLong(day.key))}<span>${esc(formatWeekdayLong(day.key))}</span></div>
      <div class="day-bar"><span style="width:${Math.max(2, (day.totalMs / maxDayMs) * 100).toFixed(1)}%"></span></div>
      <div class="day-total">${formatDuration(day.totalMs)}</div>
      <div class="day-top">${top ? esc(top.name) : '—'}</div>
    </div>`;
  }).join('');
  const entryGroups = groups.map((group) => {
    const rows = group.entries.map((entry) => {
      const category = catMap.get(entry.categoryId) || { name: 'Без категории', color: 'slate' };
      const hex = colorHex(category.color);
      const project = projectNameForEntry(context, entry);
      const meta = [
        category.name,
        entry.app ? entry.app : '',
        project ? `Проект: ${project}` : ''
      ].filter(Boolean).join(' · ');
      return `<div class="entry">
        <div class="entry-time">${formatTime(entry.start)}<span>${formatTime(entry.end)}</span></div>
        <div class="entry-main">
          <div class="entry-title">${esc(entry.title)}</div>
          <div class="entry-meta">${esc(meta)}${entry.note ? ` · ${htmlNote(entry.note)}` : ''}</div>
        </div>
        <div class="entry-duration">${formatDuration(entry.end - entry.start)}</div>
        <span class="entry-mark" style="background:${hex}"></span>
      </div>`;
    }).join('');
    return `<section class="entry-day">
      <h3>${esc(formatDayLong(group.key))}<span>${esc(formatWeekdayLong(group.key))} · ${formatDuration(group.dayTotal)}</span></h3>
      ${rows}
    </section>`;
  }).join('');

  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Biblioteka — ${esc(context.period)}</title>
<style>
:root { color-scheme: ${theme}; --ink:${theme === 'dark' ? '#e8eaec' : '#14171a'}; --muted:${theme === 'dark' ? '#9aa3ad' : '#69717b'}; --line:${theme === 'dark' ? '#2c3138' : '#e6e9ec'}; --soft:${theme === 'dark' ? '#1b1f24' : '#f6f7f8'}; --soft2:${theme === 'dark' ? '#23282f' : '#f0f2f4'}; --green:#54b435; }
* { box-sizing:border-box; }
html, body { margin:0; padding:0; background:${theme === 'dark' ? '#101214' : '#fff'}; color:var(--ink); }
body { font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "Cantarell", "Noto Sans", sans-serif; padding: 34px 40px 52px; }
.brand { display:flex; align-items:center; gap:10px; font-weight:700; letter-spacing:-.02em; font-size:16px; }
.brand-mark { width:22px; height:22px; border-radius:7px; background:#15181b; display:grid; place-items:center; }
.brand-mark::after { content:""; width:8px; height:11px; border-radius:2px; background:#8de24d; }
.header { display:flex; justify-content:space-between; align-items:flex-start; gap:24px; border-bottom:1px solid var(--line); padding-bottom:24px; margin-bottom:26px; }
h1 { margin:14px 0 4px; font-size:30px; line-height:1.15; letter-spacing:-.035em; }
.subtitle { color:var(--muted); font-size:13px; margin:0; }
.generated { text-align:right; color:var(--muted); font-size:12px; line-height:1.6; }
.kpis { display:grid; grid-template-columns:repeat(4,1fr); gap:10px; margin-bottom:24px; }
.kpi { background:var(--soft); border-radius:14px; padding:14px 16px; }
.kpi span { display:block; color:var(--muted); font-size:12px; margin-bottom:6px; }
.kpi strong { font-size:20px; letter-spacing:-.03em; font-weight:650; }
.panel { border:1px solid var(--line); border-radius:18px; padding:20px 22px; margin-bottom:20px; }
h2 { font-size:17px; margin:0 0 14px; letter-spacing:-.02em; }
h3 { font-size:14px; margin:0 0 7px; }
.stack { display:flex; height:10px; border-radius:999px; overflow:hidden; gap:2px; background:var(--soft); margin:12px 0 16px; }
.stack span { display:block; height:100%; border-radius:999px; }
.legend { display:flex; flex-wrap:wrap; gap:8px 18px; padding:0; margin:0; list-style:none; color:var(--muted); font-size:12.5px; }
.legend li { display:flex; align-items:center; gap:7px; }
.dot { display:inline-block; width:8px; height:8px; border-radius:50%; margin-right:8px; vertical-align:1px; }
table { width:100%; border-collapse:collapse; font-size:13px; }
th { text-align:left; color:var(--muted); font-weight:500; font-size:12px; padding:0 6px 8px 0; border-bottom:1px solid var(--line); }
td { padding:9px 6px 9px 0; border-bottom:1px solid var(--soft2); vertical-align:middle; }
tr:last-child td { border-bottom:none; }
.num { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; }
th.num { text-align:right; }
.bar-cell { width:34%; }
.bar { display:block; height:6px; background:var(--soft); border-radius:999px; overflow:hidden; }
.bar span { display:block; height:100%; border-radius:999px; }
.day-row { display:grid; grid-template-columns:150px 1fr 92px 110px; align-items:center; gap:14px; padding:9px 0; border-bottom:1px solid var(--soft2); font-size:12.5px; }
.day-row:last-child { border-bottom:none; }
.day-name { font-weight:550; }
.day-name span { display:block; font-weight:400; color:var(--muted); font-size:11.5px; }
.day-bar { height:7px; background:var(--soft); border-radius:999px; overflow:hidden; }
.day-bar span { display:block; height:100%; background:${theme === 'dark' ? '#9aa3ad' : '#15181b'}; border-radius:999px; }
.day-total { text-align:right; font-variant-numeric:tabular-nums; font-weight:600; }
.day-top { color:var(--muted); text-align:right; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.entry-day { margin-bottom:14px; break-inside:avoid; }
.entry-day h3 { display:flex; justify-content:space-between; gap:12px; border-bottom:1px solid var(--line); padding-bottom:6px; }
.entry-day h3 span { font-weight:400; color:var(--muted); font-size:12px; }
.entry { display:grid; grid-template-columns:92px 1fr auto 4px; gap:12px; align-items:start; padding:9px 0; border-bottom:1px solid var(--soft2); position:relative; }
.entry:last-child { border-bottom:none; }
.entry-time { font-variant-numeric:tabular-nums; font-weight:600; font-size:12.5px; }
.entry-time span { display:block; color:var(--muted); font-weight:400; }
.entry-title { font-weight:550; }
.entry-meta { color:var(--muted); font-size:11.5px; margin-top:2px; }
.entry-duration { color:var(--muted); font-size:11.5px; white-space:nowrap; padding-top:2px; }
.entry-mark { width:4px; border-radius:999px; align-self:stretch; }
.footer { margin-top:28px; padding-top:14px; border-top:1px solid var(--line); color:var(--muted); font-size:11px; display:flex; justify-content:space-between; gap:20px; }
.empty { color:var(--muted); padding:20px 0; }
@media print {
  body { padding:0; font-size:11.5px; }
  .panel, .kpi { break-inside:avoid; }
  .header { margin-bottom:18px; }
  .entry-day { page-break-inside:avoid; }
  @page { size:A4; margin:14mm; }
}
@media (max-width:760px) {
  body { padding:22px; }
  .kpis { grid-template-columns:1fr 1fr; }
  .header { flex-direction:column; }
  .generated { text-align:left; }
  .day-row { grid-template-columns:110px 1fr 80px; }
  .day-top { display:none; }
}
</style>
</head>
<body>
<header class="header">
  <div>
    <div class="brand"><span class="brand-mark"></span>biblioteka</div>
    <h1>${esc(context.period)}</h1>
    <p class="subtitle">Отчёт о работе · ${summary.count} записей · ${summary.activeDays} активных дней</p>
  </div>
  <div class="generated">Сформировано ${esc(reportTimestamp(context.generatedAt))}<br>Данные не покидали компьютер</div>
</header>
<div class="kpis">
  <div class="kpi"><span>Всего записано</span><strong>${formatDuration(summary.totalMs)}</strong></div>
  <div class="kpi"><span>Фокус без перерыва</span><strong>${formatDuration(summary.focus.ms)}</strong></div>
  <div class="kpi"><span>Отвлечения</span><strong>${formatDuration(summary.distractions.ms)}</strong></div>
  <div class="kpi"><span>В среднем за активный день</span><strong>${formatDuration(summary.averagePerActiveDay)}</strong></div>
</div>
<section class="panel">
  <h2>Категории</h2>
  <div class="stack">${segments.map((item) => `<span title="${esc(item.name)}: ${formatDuration(item.ms)}" style="flex:${Math.max(1, item.ms)} 1 0;background:${item.hex}"></span>`).join('')}</div>
  <ul class="legend">${segments.map((item) => `<li><span class="dot" style="background:${item.hex}"></span>${esc(item.name)} · ${formatDuration(item.ms)}</li>`).join('')}</ul>
  ${categoryRows ? `<table style="margin-top:16px"><thead><tr><th>Категория</th><th class="num">Время</th><th class="num">Доля</th><th>Распределение</th></tr></thead><tbody>${categoryRows}</tbody></table>` : '<div class="empty">Пока нет данных.</div>'}
</section>
<section class="panel">
  <h2>По дням</h2>
  ${dayRows || '<div class="empty">В выбранном периоде нет записей.</div>'}
</section>
<section class="panel">
  <h2>Записи</h2>
  ${entryGroups || '<div class="empty">В выбранном периоде нет записей.</div>'}
</section>
<div class="footer"><span>Biblioteka · локальный дневник работы</span><span>${esc(reportTimestamp(context.generatedAt))}</span></div>
</body>
</html>`;
}

function icsEscape(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function icsDate(ms) {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function foldLine(line) {
  const chunks = [];
  let current = '';
  let bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char, 'utf8');
    if (bytes + size > 73 && current) {
      chunks.push(current);
      current = '';
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  if (current) chunks.push(current);
  return chunks.join('\r\n ');
}

export function buildIcs({ events, categories, fromKey, toKey, now = Date.now() }) {
  const categoryNames = new Map((categories || []).map((category) => [category.id, category.name]));
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Biblioteka//Biblioteka 1.0//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Biblioteka',
    'X-WR-TIMEZONE:UTC'
  ];
  const occurrences = [];
  for (const event of events || []) {
    occurrences.push(...expandOccurrences(event, fromKey, toKey, { limit: 3000 }));
  }
  occurrences.sort((a, b) => a.startMs - b.startMs);
  for (const occurrence of occurrences) {
    const event = events.find((item) => item.id === occurrence.eventId) || occurrence;
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${icsEscape(`${occurrence.eventId}-${occurrence.dateKey}@biblioteka`)}`);
    lines.push(`DTSTAMP:${icsDate(now)}`);
    lines.push(`DTSTART:${icsDate(occurrence.startMs)}`);
    lines.push(`DTEND:${icsDate(occurrence.endMs)}`);
    lines.push(foldLine(`SUMMARY:${icsEscape(occurrence.title)}`));
    const description = [
      occurrence.note,
      `Повторение: ${describeRecurrence({ ...event, recurrence: occurrence.recurrence })}`
    ].filter(Boolean).join('\n');
    lines.push(foldLine(`DESCRIPTION:${icsEscape(description)}`));
    const categoryName = categoryNames.get(occurrence.categoryId);
    if (categoryName) lines.push(foldLine(`CATEGORIES:${icsEscape(categoryName)}`));
    lines.push('STATUS:CONFIRMED');
    const reminder = Number(occurrence.reminderMin) || 0;
    if (reminder > 0) {
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push(`DESCRIPTION:${icsEscape(`Напоминание: ${occurrence.title}`)}`);
      lines.push(`TRIGGER:-PT${Math.min(reminder, 1440)}M`);
      lines.push('END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}
