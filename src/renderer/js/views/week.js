import {
  addDays,
  endOfDayMs,
  formatDayLong,
  formatDayShort,
  formatWeekRange,
  formatWeekdayLong,
  isToday,
  startOfDayMs,
  todayKey,
  weekKeys
} from '../../../shared/date.js';
import { getCategory } from '../../../shared/categories.js';
import { computeSummary } from '../../../shared/stats.js';
import {
  formatCount,
  formatDuration,
  formatPercent,
  formatRelativeDelta
} from '../../../shared/format.js';
import {
  bigDuration,
  categoryClass,
  dateNav,
  esc,
  pageHead,
  segmented
} from '../dom.js';
import { weekRange } from '../ranges.js';
import { icon } from '../icons.js';
import { mascot } from '../mascot.js';

function deltaChip(delta, { goodWhenUp = true } = {}) {
  if (!delta || delta.direction === 'none') return '<span class="week-compare">нет сравнения</span>';
    const good = delta.direction === 'flat' ? true : (delta.direction === 'up') === goodWhenUp;
  return `<span class="week-compare ${delta.direction === 'flat' ? '' : good ? 'is-up' : 'is-down'}">${esc(delta.label)} к прошлой неделе</span>`;
}

function renderKpis(summary, previous) {
  const totalDelta = formatRelativeDelta(summary.totalMs, previous.totalMs);
  const focusDelta = formatRelativeDelta(summary.focus.ms, previous.focus.ms);
  const avg = summary.activeDays ? summary.totalMs / summary.activeDays : 0;
  const prevAvg = previous.activeDays ? previous.totalMs / previous.activeDays : 0;
  const avgDelta = formatRelativeDelta(avg, prevAvg);
  return `<div class="week-kpis">
    <div class="week-kpi">
      <div class="week-kpi__label">Всего за неделю</div>
      <div class="week-kpi__value">${formatDuration(summary.totalMs)}</div>
      <div class="week-kpi__delta ${totalDelta.direction === 'up' ? 'is-up' : totalDelta.direction === 'down' ? 'is-down' : ''}">${esc(totalDelta.label)}</div>
    </div>
    <div class="week-kpi">
      <div class="week-kpi__label">В среднем за день</div>
      <div class="week-kpi__value">${formatDuration(avg)}</div>
      <div class="week-kpi__delta ${avgDelta.direction === 'up' ? 'is-up' : avgDelta.direction === 'down' ? 'is-down' : ''}">${esc(avgDelta.label)}</div>
    </div>
    <div class="week-kpi">
      <div class="week-kpi__label">Фокус без перерыва</div>
      <div class="week-kpi__value">${formatDuration(summary.focus.ms)}</div>
      <div class="week-kpi__delta ${focusDelta.direction === 'up' ? 'is-up' : focusDelta.direction === 'down' ? 'is-down' : ''}">${esc(focusDelta.label)}</div>
    </div>
    <div class="week-kpi">
      <div class="week-kpi__label">Отвлечения</div>
      <div class="week-kpi__value">${formatDuration(summary.distractions.ms)}</div>
      <div class="week-kpi__delta">${formatCount(summary.distractions.count, 'случай', 'случая', 'случаев')}</div>
    </div>
  </div>`;
}

function renderDays(state, summary, startKey) {
  const keys = weekKeys(startKey);
  const dayMap = new Map(summary.byDay.map((day) => [day.key, day]));
  const max = Math.max(1, ...keys.map((key) => dayMap.get(key)?.totalMs || 0));
  return `<div class="week-days">${keys.map((key) => {
    const day = dayMap.get(key) || { totalMs: 0, byCategory: [], count: 0 };
    const width = day.totalMs ? Math.max(2, (day.totalMs / max) * 100) : 0;
    const segments = (day.byCategory || []).filter((item) => item.ms > 0).map((item) => (
      `<span class="${categoryClass(item.color)}" style="flex:${Math.max(1, item.ms)} 1 0"></span>`
    )).join('');
    const today = isToday(key);
    return `<a class="week-day ${today ? 'is-today' : ''}" href="#/day/${key}">
      <span class="week-day__date">
        <span class="week-day__name">${esc(formatWeekdayLong(key))}</span>
        ${esc(formatDayShort(key))}${today ? ' · сегодня' : ''}
      </span>
      <span class="week-day__track"><span class="week-day__bar" style="width:${width}%">${segments}</span></span>
      <span class="week-day__total">${day.totalMs ? formatDuration(day.totalMs) : '—'}</span>
    </a>`;
  }).join('')}</div>`;
}

export function renderWeek(state) {
  const anchor = state.route.dateKey;
  const range = weekRange(anchor);
  const categories = state.settings?.categories || [];
  const now = Date.now();
  const summary = computeSummary(state.data.entries || [], {
    categories,
    now,
    fromMs: startOfDayMs(range.startKey),
    toMs: endOfDayMs(range.endKey)
  });
  const previous = computeSummary(state.data.entries || [], {
    categories,
    now,
    fromMs: startOfDayMs(range.prevFromKey),
    toMs: endOfDayMs(range.prevToKey)
  });
  const totalDelta = formatRelativeDelta(summary.totalMs, previous.totalMs);
  const todayNow = todayKey();
  const currentWeek = todayNow >= range.startKey && todayNow <= range.endKey;
  const headline = currentWeek ? 'Текущая неделя' : 'Неделя';
  const today = todayKey();
  const tools = `${segmented([
    { label: 'День', href: `#/day/${anchor}`, active: false },
    { label: 'Неделя', href: `#/week/${anchor}`, active: true }
  ])}${dateNav({
    prev: `#/week/${addDays(anchor, -7)}`,
    next: `#/week/${addDays(anchor, 7)}`,
    today: `#/week/${today}`
  })}`;
  const header = pageHead({
    eyebrow: headline,
    title: esc(formatWeekRange(anchor)),
    subtitle: `${formatDuration(summary.totalMs)} записано · ${formatCount(summary.activeDays, 'активный день', 'активных дня', 'активных дней')}`,
    tools
  });

  if (!summary.totalMs && !state.data.loading) {
    return {
      html: `<div class="week-view view" data-view="week">
        ${header}
        <section class="card empty-state" style="padding:56px 24px">
          ${mascot({ size: 170 })}
          <div class="empty-state__copy">
            <h3>Неделя только начинается</h3>
            <p>Включите запись или добавьте задачу — здесь появятся дни, категории и фокус.</p>
            <button type="button" class="btn btn-primary" data-action="new-entry">${icon('plus', { size: 15 })}Добавить запись</button>
          </div>
        </section>
      </div>`
    };
  }

  return {
    html: `<div class="week-view view" data-view="week">
      ${header}
      ${state.data.error ? `<div class="error-banner">${icon('alert', { size: 15 })} ${esc(state.data.error)}</div>` : ''}
      <div class="week-layout">
        <section class="card week-main">
          <div class="card-head">
            <div class="card-title">${icon('calendar-days', { size: 15 })} По дням</div>
            ${deltaChip(totalDelta)}
          </div>
          ${renderKpis(summary, previous)}
          ${renderDays(state, summary, range.startKey)}
        </section>
        <aside class="week-side">
          <section class="card">
            <div class="card-head">
              <div class="card-title">${icon('chart', { size: 15 })} Категории</div>
              <span class="card-sub">${formatDuration(summary.totalMs)}</span>
            </div>
            ${summary.byCategory.length ? `<div class="week-legend">${summary.byCategory.map((item) => {
              const category = getCategory(categories, item.id) || item;
              return `<div class="week-legend__row">
                <span class="week-legend__name"><span class="dot ${categoryClass(category.color)}"></span>${esc(item.name)}</span>
                <span class="week-legend__value">${formatDuration(item.ms)} · ${formatPercent(item.ms, summary.totalMs)}</span>
              </div>
              <div class="week-legend__bar"><span class="${categoryClass(category.color)}" style="width:${Math.max(2, (item.ms / summary.totalMs) * 100)}%"></span></div>`;
            }).join('')}</div>` : '<p class="muted small">Пока нет данных за неделю.</p>'}
          </section>
          <section class="card">
            <div class="card-head">
              <div class="card-title">${icon('target', { size: 15 })} Фокус</div>
            </div>
            <div class="big-time" style="margin-bottom:8px">${bigDuration(summary.focus.ms)}</div>
            <p class="focus-caption">${esc(summary.focus.title || 'Дольше всего без перерыва')}</p>
            <div class="mini-rows" style="margin-top:4px">
              <div class="mini-row"><span>Переключений</span><strong>${summary.switches}</strong></div>
              <div class="mini-row"><span>Самая длинная запись</span><strong>${summary.longestEntry ? esc(summary.longestEntry.title) : '—'}</strong></div>
              <div class="mini-row"><span>Пик активности</span><strong>${String(summary.peakHour).padStart(2, '0')}:00</strong></div>
            </div>
          </section>
          <section class="card">
            <div class="card-head">
              <div class="card-title">${icon('bell', { size: 15 })} Отвлечения</div>
            </div>
            <p class="stat-insight">${summary.distractions.count ? `${formatCount(summary.distractions.count, 'случай', 'случая', 'случаев')} на ${formatDuration(summary.distractions.ms)}.` : 'На этой неделе отвлечений не было.'}</p>
            ${summary.distractions.items.slice(0, 3).map((item) => `<div class="distraction-row"><span class="dot c-rose"></span><span class="distraction-row__title">${esc(item.title)}</span><span class="distraction-row__time">${formatDuration(item.ms)}</span></div>`).join('')}
          </section>
        </aside>
      </div>
    </div>`
  };
}
