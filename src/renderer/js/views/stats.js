import {
  endOfDayMs,
  formatDateRange,
  formatDayLong,
  formatDayShort,
  formatTime,
  startOfDayMs,
  toDayKey
} from '../../../shared/date.js';
import { computeSummary } from '../../../shared/stats.js';
import {
  formatCount,
  formatDuration,
  formatRelativeDelta,
  formatPercent
} from '../../../shared/format.js';
import {
  bigDuration,
  categoryClass,
  esc,
  pageHead
} from '../dom.js';
import {
  chartLegend,
  columnChart,
  donutChart,
  hourBars,
  horizontalBars,
  yearHeatmap
} from '../components/charts.js';
import { statsRange } from '../ranges.js';
import { icon } from '../icons.js';
import { mascot } from '../mascot.js';

function scopeButtons(mode) {
  return `<div class="segmented" role="tablist">
    ${[
      ['7', '7 дней'],
      ['30', '30 дней'],
      ['90', '90 дней'],
      ['year', 'Год'],
      ['custom', 'Период']
    ].map(([value, label]) => `<button type="button" class="seg-btn ${mode === value ? 'is-active' : ''}" data-action="stats-mode" data-value="${value}">${label}</button>`).join('')}
  </div>`;
}

function deltaText(current, previous, { lowerIsBetter = false } = {}) {
  const delta = formatRelativeDelta(current, previous);
  if (delta.direction === 'none') return '<div class="kpi__delta">нет данных для сравнения</div>';
  if (delta.direction === 'flat') return '<div class="kpi__delta">как в прошлом периоде</div>';
  const improved = lowerIsBetter ? delta.direction === 'down' : delta.direction === 'up';
  return `<div class="kpi__delta ${improved ? 'is-up' : 'is-down'}">${esc(delta.label)} к прошлому периоду</div>`;
}

function bestDay(summary) {
  return summary.byDay.reduce((best, day) => (day.totalMs > (best?.totalMs || 0) ? day : best), null);
}

export function renderStats(state) {
  const range = statsRange(state);
  const categories = state.settings?.categories || [];
  const projects = state.projects || [];
  const now = Date.now();
  const summary = computeSummary(state.data.entries || [], {
    categories,
    projects,
    now,
    fromMs: startOfDayMs(range.fromKey),
    toMs: endOfDayMs(range.toKey)
  });
  const previous = computeSummary(state.data.entries || [], {
    categories,
    projects,
    now,
    fromMs: startOfDayMs(range.prevFromKey),
    toMs: endOfDayMs(range.prevToKey)
  });
  const tools = `${scopeButtons(range.mode)}${range.mode === 'custom' ? `
    <form class="custom-range" data-form="stats-range">
      <input type="date" name="from" value="${esc(range.fromKey)}" aria-label="С даты">
      <input type="date" name="to" value="${esc(range.toKey)}" aria-label="По дату">
      <button type="submit" class="btn btn-primary btn-sm">Показать</button>
    </form>` : ''}
    <button type="button" class="btn btn-secondary btn-sm" data-action="export-open" data-context="stats" data-from="${range.fromKey}" data-to="${range.toKey}">
      ${icon('download', { size: 15 })}Выгрузить
    </button>`;
  const period = range.fromKey === range.toKey ? formatDayLong(range.fromKey) : formatDateRange(range.fromKey, range.toKey);
  const header = pageHead({
    eyebrow: 'Аналитика · обновляется локально',
    title: 'Статистика',
    subtitle: `${esc(period)} · ${formatDuration(summary.totalMs)} записано`,
    tools
  });

  if (!summary.totalMs && !state.data.loading) {
    return {
      html: `<div class="stats-view view" data-view="stats">
        ${header}
        <section class="card empty-state" style="padding:58px 24px">
          ${mascot({ size: 170 })}
          <div class="empty-state__copy">
            <h3>Здесь появится статистика</h3>
            <p>После нескольких записей Biblioteka покажет, на что уходит время, когда вы работаете и где теряете фокус.</p>
            <button type="button" class="btn btn-primary" data-action="new-entry">${icon('plus', { size: 15 })}Добавить запись</button>
          </div>
        </section>
      </div>`
    };
  }

  const best = bestDay(summary);
  const top = summary.byCategory[0];
  const peak = summary.byHour.some((value) => value > 0) ? summary.peakHour : null;
  const avg = summary.activeDays ? summary.totalMs / summary.activeDays : 0;
  const avgPrev = previous.activeDays ? previous.totalMs / previous.activeDays : 0;
  const insights = [
    top ? { icon: 'chart', text: `Больше всего времени — <strong>${esc(top.name.toLowerCase())}</strong>, ${formatDuration(top.ms)} (${formatPercent(top.ms, summary.totalMs)}).` } : null,
    peak !== null ? { icon: 'clock', text: `Пик активности — <strong>${String(peak).padStart(2, '0')}:00</strong>.` } : null,
    best ? { icon: 'calendar', text: `Лучший день — <strong>${esc(formatDayLong(best.key))}</strong>, ${formatDuration(best.totalMs)}.` } : null,
    summary.focus.ms ? { icon: 'target', text: `Дольше всего без перерыва — <strong>${esc(summary.focus.title)}</strong>, ${formatDuration(summary.focus.ms)}.` } : null,
    summary.distractions.count ? { icon: 'bell', text: `Отвлечения: <strong>${summary.distractions.count}</strong> на ${formatDuration(summary.distractions.ms)}.` } : null
  ].filter(Boolean);

  return {
    html: `<div class="stats-view view" data-view="stats">
      ${header}
      ${state.data.error ? `<div class="error-banner">${icon('alert', { size: 15 })} ${esc(state.data.error)}</div>` : ''}
      <div class="stats-kpis">
        <div class="kpi">
          <div class="kpi__label">${icon('clock', { size: 13 })} Всего записано</div>
          <div class="kpi__value">${formatDuration(summary.totalMs)}</div>
          ${deltaText(summary.totalMs, previous.totalMs)}
        </div>
        <div class="kpi">
          <div class="kpi__label">${icon('calendar-days', { size: 13 })} В среднем за активный день</div>
          <div class="kpi__value">${formatDuration(avg)}</div>
          ${deltaText(avg, avgPrev)}
        </div>
        <div class="kpi">
          <div class="kpi__label">${icon('target', { size: 13 })} Фокус без перерыва</div>
          <div class="kpi__value">${formatDuration(summary.focus.ms)}</div>
          ${deltaText(summary.focus.ms, previous.focus.ms)}
        </div>
        <div class="kpi">
          <div class="kpi__label">${icon('bell', { size: 13 })} Отвлечения</div>
          <div class="kpi__value">${formatDuration(summary.distractions.ms)}</div>
          ${deltaText(summary.distractions.ms, previous.distractions.ms, { lowerIsBetter: true })}
        </div>
      </div>
      <div class="stats-grid">
        <div class="stats-main">
          ${range.mode === 'year' ? `<section class="card chart-card">
            <div class="chart-head">
              <div>
                <h2>Тепловая карта года</h2>
                <p>${range.toKey.slice(0, 4)} · ${formatCount(summary.activeDays, 'активный день', 'активных дня', 'активных дней')} за год</p>
              </div>
            </div>
            ${yearHeatmap(summary.byDay, { year: Number(range.toKey.slice(0, 4)) })}
          </section>` : ''}
          <section class="card chart-card">
            <div class="chart-head">
              <div>
                <h2>По дням</h2>
                <p>${formatCount(summary.activeDays, 'активный день', 'активных дня', 'активных дней')} · ${formatDuration(summary.totalMs)}</p>
              </div>
              <span class="badge">${formatDuration(summary.averagePerActiveDay)} в среднем</span>
            </div>
            ${columnChart(summary.byDay)}
            ${chartLegend(summary.byCategory, summary.totalMs)}
          </section>
          <section class="card chart-card">
            <div class="chart-head">
              <div>
                <h2>Категории</h2>
                <p>Распределение времени за период</p>
              </div>
            </div>
            <div class="donut-wrap">
              ${donutChart(summary.byCategory, summary.totalMs, { size: 170 })}
              ${chartLegend(summary.byCategory, summary.totalMs, { percent: true })}
            </div>
          </section>
          <section class="card chart-card">
            <div class="chart-head">
              <div>
                <h2>Активность по часам</h2>
                <p>${peak !== null ? `Пик — ${String(peak).padStart(2, '0')}:00` : 'Пока нет данных'}</p>
              </div>
            </div>
            ${hourBars(summary.byHour)}
          </section>
        </div>
        <aside class="stats-side">
          <section class="card chart-card">
            <div class="chart-head">
              <div>
                <h2>Приложения</h2>
                <p>Где прошло больше всего времени</p>
              </div>
            </div>
            ${horizontalBars(summary.byApp.map((item) => ({ ...item, name: item.app, color: 'blue' })), { limit: 7 })}
          </section>
          ${summary.byProject.length ? `<section class="card chart-card">
            <div class="chart-head">
              <div>
                <h2>Проекты</h2>
                <p>${summary.projectMs ? `${formatPercent(summary.projectMs, summary.totalMs)} всего времени привязано к проектам` : 'Время, привязанное к проектам'}</p>
              </div>
            </div>
            ${horizontalBars(summary.byProject.map((item) => ({ ...item, name: item.name, color: item.color || 'teal' })), { limit: 7 })}
            <a class="btn btn-ghost btn-sm" href="#/plan/" style="margin-top:10px">${icon('folder', { size: 14 })}Открыть проекты и план</a>
          </section>` : ''}
          <section class="card chart-card">
            <div class="chart-head">
              <div>
                <h2>Наблюдения</h2>
                <p>Что заметно в этом периоде</p>
              </div>
            </div>
            <div class="insight-list">
              ${insights.length ? insights.map((item) => `<div class="insight-row">${icon(item.icon, { size: 14 })}<span>${item.text}</span></div>`).join('') : '<div class="insight-row"><span>Пока недостаточно данных для выводов.</span></div>'}
            </div>
          </section>
          <section class="card chart-card">
            <div class="chart-head">
              <div>
                <h2>Самая длинная запись</h2>
                <p>${summary.longestEntry ? `${esc(formatDayShort(toDayKey(summary.longestEntry.start)))} · ${formatTime(summary.longestEntry.start)}–${formatTime(summary.longestEntry.end)}` : 'Нет данных'}</p>
              </div>
            </div>
            ${summary.longestEntry ? `<div class="big-time" style="margin:2px 0 7px">${bigDuration(summary.longestEntry.ms)}</div>
              <p class="stat-insight" style="margin-bottom:0">${esc(summary.longestEntry.title)}</p>` : '<p class="muted small">Добавьте записи, чтобы увидеть самую длинную задачу.</p>'}
          </section>
        </aside>
      </div>
    </div>`
  };
}
