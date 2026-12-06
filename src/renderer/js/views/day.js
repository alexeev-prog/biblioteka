import {
  addDays,
  endOfDayMs,
  formatDayLong,
  formatTime,
  formatWeekdayLong,
  isToday,
  minutesOfDay,
  startOfDayMs,
  todayKey
} from '../../../shared/date.js';
import { categoryMap, getCategory } from '../../../shared/categories.js';
import { activityMeta, classifyActivity } from '../../../shared/activity.js';
import { projectName } from '../../../shared/projects.js';
import { occurrencesForDay } from '../../../shared/recurrence.js';
import { daySummary, buildDayInsight, categorySegments } from '../../../shared/stats.js';
import { formatCount, formatDuration, pluralRu } from '../../../shared/format.js';
import {
  bigDuration,
  categoryChips,
  categoryClass,
  dateNav,
  esc,
  pageHead,
  segmented,
  stackBar,
  truncate
} from '../dom.js';
import { icon } from '../icons.js';
import { mascot } from '../mascot.js';

const DEFAULT_HOUR_HEIGHT = 88;
const MIN_HOUR_HEIGHT = 64;
const MAX_HOUR_HEIGHT = 128;
const MIN_BLOCK_PX = 32;
let lastAutoScrollKey = null;

function timelineHourHeight(state) {
  const value = Number(state.settings?.ui?.timelineZoom);
  if (!Number.isFinite(value)) return DEFAULT_HOUR_HEIGHT;
  return Math.min(MAX_HOUR_HEIGHT, Math.max(MIN_HOUR_HEIGHT, Math.round(value / 8) * 8));
}

function entryActivity(entry) {
  return classifyActivity({
    title: entry.title,
    app: entry.app,
    categoryId: entry.categoryId
  });
}

function dayEntriesFiltered(state, entries) {
  const categoryFilter = state.ui?.dayCategoryId || 'all';
  if (categoryFilter === 'all') return entries;
  return entries.filter((entry) => entry.categoryId === categoryFilter);
}

function liveEntries(state, now) {
  const liveId = state.tracking?.currentEntryId;
  const manualId = state.tracking?.manual?.id;
  return (state.data.entries || []).map((entry) => {
    if (entry.id === liveId || entry.id === manualId) {
      return { ...entry, end: Math.max(entry.end, Math.min(now, endOfDayMs(state.route.dateKey))) };
    }
    return entry;
  });
}

function layoutBlocks(entries, dayKey, now, state, hourHeight = DEFAULT_HOUR_HEIGHT) {
  const pxPerMinute = hourHeight / 60;
  const minVisualMinutes = MIN_BLOCK_PX / pxPerMinute;
  const dayStart = startOfDayMs(dayKey);
  const dayEnd = endOfDayMs(dayKey);
  const liveId = state.tracking?.currentEntryId;
  const manualId = state.tracking?.manual?.id;
  const items = [];
  for (const entry of entries) {
    let start = Math.max(entry.start, dayStart);
    let end = Math.min(entry.end, dayEnd);
    if ((entry.id === liveId || entry.id === manualId) && entry.end <= now) {
      end = Math.max(end, Math.min(now, dayEnd));
    }
    if (!(end > start)) continue;
    const startMin = (start - dayStart) / 60_000;
    const endMin = (end - dayStart) / 60_000;
    items.push({
      entry,
      start,
      end,
      startMin,
      endMin,
      visualEndMin: Math.min(1440, Math.max(endMin, startMin + minVisualMinutes))
    });
  }
  items.sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);
  const groups = [];
  let group = null;
  for (const item of items) {
    if (!group || item.startMin >= group.endMin) {
      group = { items: [], endMin: item.visualEndMin };
      groups.push(group);
    }
    group.endMin = Math.max(group.endMin, item.visualEndMin);
    group.items.push(item);
  }
  for (const currentGroup of groups) {
    const laneEnds = [];
    for (const item of currentGroup.items) {
      let lane = laneEnds.findIndex((end) => item.startMin >= end - 0.01);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(item.visualEndMin);
      } else {
        laneEnds[lane] = item.visualEndMin;
      }
      item.lane = lane;
    }
    currentGroup.laneCount = Math.max(1, laneEnds.length);
    for (const item of currentGroup.items) {
      item.laneCount = currentGroup.laneCount;
    }
  }
  return items;
}

function renderBlock(item, state, now, hourHeight) {
  const { entry, startMin, endMin } = item;
  const pxPerMinute = hourHeight / 60;
  const live = entry.id === state.tracking?.currentEntryId || entry.id === state.tracking?.manual?.id;
  const durationMin = Math.max(0, endMin - startMin);
  const rawHeight = durationMin * pxPerMinute;
  const height = Math.max(MIN_BLOCK_PX, rawHeight);
  const top = startMin * pxPerMinute;
  const compact = rawHeight < 50;
  const laneCount = Math.max(1, item.laneCount || 1);
  const width = 100 / laneCount;
  const left = width * (item.lane || 0);
  const category = getCategory(state.settings?.categories || [], entry.categoryId) || { color: 'slate', name: 'Другое' };
  const end = live ? Math.max(entry.end, Math.min(now, endOfDayMs(state.route.dateKey))) : Math.min(entry.end, endOfDayMs(state.route.dateKey));
  const activity = entryActivity(entry);
  const project = projectName(state.projects, entry.projectId);
  const meta = `${formatTime(entry.start)}–${formatTime(end)} · ${activity.label}${project ? ` · ${project}` : ''}${entry.app ? ` · ${truncate(entry.app, 30)}` : ''}`;
  const liveLabel = live ? ' · идёт запись' : '';
  const tooltip = `${entry.title} · ${formatTime(entry.start)}–${formatTime(end)} · ${category.name}${project ? ` · ${project}` : ''} · ${activity.label}${entry.app ? ` · ${entry.app}` : ''}`;
  return `<button type="button" class="time-entry ${categoryClass(category.color)} ${compact ? 'is-compact' : ''} ${live ? 'is-live' : ''}"
    style="top:${top.toFixed(2)}px;height:${height.toFixed(2)}px;left:calc(${left.toFixed(3)}% + 3px);width:calc(${width.toFixed(3)}% - 6px)"
    data-action="edit-entry" data-entry-id="${esc(entry.id)}" data-start="${entry.start}" data-kind="${activity.kind}"
    data-tooltip="${esc(tooltip)}"
    aria-label="${esc(`${entry.title}, ${formatTime(entry.start)}–${formatTime(end)}, ${category.name}, ${activity.label}`)}">
    <span class="time-entry__inner">
      <span class="time-entry__title">${esc(entry.title)}</span>
      <span class="time-entry__meta">${esc(meta)}${liveLabel}</span>
    </span>
  </button>`;
}

function renderTimeline(state, summary, now, dayKey) {
  const hourHeight = timelineHourHeight(state);
  const pxPerMinute = hourHeight / 60;
  const filtered = dayEntriesFiltered(state, liveEntries(state, now));
  const items = layoutBlocks(filtered, dayKey, now, state, hourHeight);
  const blocks = items.map((item) => renderBlock(item, state, now, hourHeight)).join('');
  const labels = Array.from({ length: 24 }, (_, hour) => {
    const top = hour * hourHeight;
    return `<span class="hour-label" style="top:${top}px">${String(hour).padStart(2, '0')}:00</span>`;
  }).join('');
  const rows = Array.from({ length: 24 }, (_, hour) => (
    `<div class="hour-row" data-action="quick-add" data-hour="${hour}" aria-hidden="true"></div>`
  )).join('');
  const nowTop = minutesOfDay(now) * pxPerMinute;
  const today = isToday(dayKey, now);
  const empty = !filtered.length && !state.data.loading;
  return `<div class="timeline" data-timeline style="--hour-h:${hourHeight}px">
    <div class="timeline__scroll">
      <div class="timeline__body">
        <div class="timeline__labels">${labels}</div>
        <div class="timeline__canvas">
          ${rows}
          <div class="entries-layer">${blocks}</div>
          ${today ? `<div class="now-line" data-now-line data-day="${dayKey}" style="top:${nowTop.toFixed(2)}px"><span class="now-label">Сейчас</span></div>` : ''}
        </div>
      </div>
    </div>
    ${empty ? `<div class="timeline-empty">
      ${mascot({ size: 96 })}
      <h3>День пока пуст</h3>
      <p>Включите запись или добавьте задачу — лента начнёт собираться сама.</p>
      <div class="timeline-empty__actions">
        <button type="button" class="btn btn-primary btn-sm" data-action="new-entry">${icon('plus', { size: 15 })}Запись</button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="manual-start">${icon('play', { size: 14 })}Задача</button>
      </div>
    </div>` : ''}
    ${state.data.loading ? '<div class="timeline-loading"><span></span></div>' : ''}
  </div>`;
}

function renderActivityBreakdown(entries, now, dayKey) {
  const map = new Map();
  for (const entry of entries) {
    if (!(entry.end > entry.start)) continue;
    const activity = entryActivity(entry);
    const end = Math.min(entry.end, endOfDayMs(dayKey));
    const ms = Math.max(0, end - entry.start);
    if (!ms) continue;
    const current = map.get(activity.kind) || { ...activity, ms: 0 };
    current.ms += ms;
    map.set(activity.kind, current);
  }
  const items = [...map.values()].sort((a, b) => b.ms - a.ms).slice(0, 5);
  if (!items.length) return '';
  return `<div class="activity-breakdown" aria-label="Чем был заполнен день">
    ${items.map((item) => `<span class="activity-breakdown__item">${icon(item.icon, { size: 12 })}<span>${esc(item.label)}</span><strong>${formatDuration(item.ms)}</strong></span>`).join('')}
  </div>`;
}

function renderDayCard(summary, state, entries = []) {
  const segments = categorySegments(summary);
  return `<section class="card stat-card">
    <div class="card-head">
      <div class="card-title">${icon('sparkles', { size: 15 })} Ваш день</div>
      ${isToday(state.route.dateKey) ? '<span class="today-chip">сегодня</span>' : ''}
    </div>
    <p class="stat-insight">${esc(buildDayInsight(summary))}</p>
    <div class="big-time">${bigDuration(summary.totalMs)}</div>
    ${stackBar(summary.byCategory, summary.totalMs)}
    ${categoryChips(summary.byCategory, { max: 8 }) || '<p class="muted small">Категории появятся вместе с записями.</p>'}
    ${renderActivityBreakdown(entries, Date.now(), state.route.dateKey)}
  </section>`;
}

function renderFocusCard(summary) {
  const focus = summary.focus;
  return `<section class="card stat-card">
    <div class="card-head">
      <div class="card-title">${icon('target', { size: 15 })} Ваш фокус</div>
    </div>
    ${focus.ms > 0 ? `<div class="big-time">${bigDuration(focus.ms)}</div>
      <p class="focus-caption">${esc(focus.title || 'Дольше всего без перерыва')}</p>` : '<p class="stat-insight">Пока нет длинных отрезков без перерыва. Они появятся, когда работа идёт подряд.</p>'}
    <div class="mini-rows">
      <div class="mini-row"><span>Самая длинная запись</span><strong>${summary.longestEntry ? esc(truncate(summary.longestEntry.title, 36)) : '—'}</strong></div>
      <div class="mini-row"><span>Переключений за день</span><strong>${summary.switches}</strong></div>
      <div class="mini-row"><span>Активных записей</span><strong>${summary.count}</strong></div>
    </div>
  </section>`;
}

function renderDistractions(summary, categories) {
  const { count, ms, items } = summary.distractions;
  return `<section class="card stat-card">
    <div class="card-head">
      <div class="card-title card-title--danger">${icon('bell', { size: 15 })} Отвлечения</div>
      ${count > 0 ? `<span class="badge badge--danger">${formatDuration(ms)}</span>` : ''}
    </div>
    ${count > 0 ? `<p class="stat-insight">${count} ${pluralRu(count, 'отвлечение', 'отвлечения', 'отвлечений')} за день. ${esc(items[0]?.title || '')}${items.length > 1 ? ' и другое' : ''}.</p>
      <div class="distraction-list">
        ${items.slice(0, 3).map((item) => {
          const category = getCategory(categories, item.categoryId) || { color: 'rose' };
          return `<div class="distraction-row ${categoryClass(category.color)}">
            <span class="dot"></span>
            <span class="distraction-row__title">${esc(item.title)}</span>
            <span class="distraction-row__time">${formatDuration(item.ms)}</span>
          </div>`;
        }).join('')}
      </div>` : `<p class="stat-insight">Сегодня без отвлечений. Хороший темп — так держать.</p>
      <div class="mini-row"><span>Отвлечения</span><strong>0 мин</strong></div>`}
  </section>`;
}

function renderScheduleMini(state, dayKey, now) {
  const events = state.data.scheduleLoaded ? (state.data.schedule || []) : [];
  const occurrences = occurrencesForDay(events, dayKey);
  const items = occurrences.slice(0, 3).map((occurrence) => {
    const category = getCategory(state.settings?.categories || [], occurrence.categoryId) || { color: 'slate' };
    const isNow = now >= occurrence.startMs && now < occurrence.endMs;
    return `<div class="schedule-mini__item ${isNow ? 'is-now' : ''}">
      <span class="schedule-mini__time">${formatTime(occurrence.startMs)}</span>
      <span class="dot ${categoryClass(category.color)}"></span>
      <span class="schedule-mini__title">${esc(occurrence.title)}</span>
    </div>`;
  }).join('');
  return `<section class="card stat-card">
    <div class="card-head">
      <div class="card-title">${icon('calendar', { size: 15 })} Расписание</div>
      <a class="link" href="#/schedule/${dayKey}">Открыть</a>
    </div>
    ${items || `<p class="schedule-mini__empty">На этот день ничего не запланировано.</p>
      <button type="button" class="btn btn-secondary btn-sm" data-action="new-event" data-date="${dayKey}">${icon('plus', { size: 14 })}Событие</button>`}
  </section>`;
}

function renderDayList(state, now, dayKey) {
  const items = dayEntriesFiltered(state, liveEntries(state, now))
    .filter((entry) => entry.end > entry.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  if (!items.length && !state.data.loading) {
    return `<div class="day-list-empty">
      ${mascot({ size: 88 })}
      <h3>День пока пуст</h3>
      <p>Добавьте запись или включите автоматическую запись.</p>
      <div class="timeline-empty__actions">
        <button type="button" class="btn btn-primary btn-sm" data-action="new-entry">${icon('plus', { size: 15 })}Запись</button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="manual-start">${icon('play', { size: 14 })}Задача</button>
      </div>
    </div>`;
  }
  return `<div class="day-list" data-day-list>
    ${items.map((entry) => {
      const category = getCategory(state.settings?.categories || [], entry.categoryId) || { color: 'slate', name: 'Другое' };
      const live = entry.id === state.tracking?.currentEntryId || entry.id === state.tracking?.manual?.id;
      const end = live ? Math.max(entry.end, Math.min(now, endOfDayMs(dayKey))) : Math.min(entry.end, endOfDayMs(dayKey));
      const duration = Math.max(0, end - entry.start);
      const activity = entryActivity(entry);
      const project = projectName(state.projects, entry.projectId);
      return `<button type="button" class="day-list__item ${categoryClass(category.color)} ${live ? 'is-live' : ''}"
        data-action="edit-entry" data-entry-id="${esc(entry.id)}" data-start="${entry.start}" data-kind="${activity.kind}"
        aria-label="${esc(`${entry.title}, ${formatTime(entry.start)}–${formatTime(end)}, ${category.name}, ${activity.label}`)}">
        <span class="day-list__time"><strong>${formatTime(entry.start)}</strong><span>${formatTime(end)}</span></span>
        <span class="day-list__body">
          <span class="day-list__title">${esc(entry.title)}</span>
          <span class="day-list__meta">${esc(category.name)} · ${esc(activity.label)}${project ? ` · ${esc(project)}` : ''}${entry.app ? ` · ${esc(entry.app)}` : ''}${live ? ' · идёт запись' : ''}</span>
        </span>
        <span class="day-list__duration">${formatDuration(duration)}</span>
      </button>`;
    }).join('')}
    ${state.data.loading ? '<div class="timeline-loading"><span></span></div>' : ''}
  </div>`;
}

function renderActivityStrip(state, entries, now, dayKey) {
  const items = dayEntriesFiltered(state, entries)
    .filter((entry) => entry.end > entry.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  if (!items.length || state.data.loading) return '';
  const dayEnd = endOfDayMs(dayKey);
  const totalMs = items.reduce((sum, entry) => sum + Math.max(0, Math.min(entry.end, dayEnd) - entry.start), 0);
  const visible = items.slice(0, 8);
  const chips = visible.map((entry) => {
    const category = getCategory(state.settings?.categories || [], entry.categoryId) || { color: 'slate', name: 'Другое' };
    const activity = entryActivity(entry);
    const project = projectName(state.projects, entry.projectId);
    const live = entry.id === state.tracking?.currentEntryId || entry.id === state.tracking?.manual?.id;
    const end = live ? Math.max(entry.end, Math.min(now, dayEnd)) : Math.min(entry.end, dayEnd);
    const duration = Math.max(0, end - entry.start);
    return `<button type="button" class="activity-chip ${categoryClass(category.color)} ${live ? 'is-live' : ''}"
      data-action="edit-entry" data-entry-id="${esc(entry.id)}" data-start="${entry.start}" data-kind="${activity.kind}"
      title="${esc(`${entry.title} · ${formatTime(entry.start)}–${formatTime(end)} · ${category.name} · ${activity.label}`)}">
      <span class="activity-chip__time">${formatTime(entry.start)}</span>
      <span class="activity-chip__body">
        <span class="activity-chip__title">${esc(entry.title)}</span>
        <span class="activity-chip__meta">${icon(activity.icon, { size: 11 })}${esc(activity.label)}${project ? ` · ${esc(project)}` : ''}${entry.app ? ` · ${esc(entry.app)}` : ''}${live ? ' · идёт запись' : ''}</span>
      </span>
      <span class="activity-chip__duration">${formatDuration(duration)}</span>
    </button>`;
  }).join('');
  const hidden = items.length - visible.length;
  return `<div class="activity-strip" aria-label="Активности дня">
    <div class="activity-strip__head">
      <span>${icon('activity', { size: 13 })} Активности</span>
      <span>${formatCount(items.length, 'запись', 'записи', 'записей')} · ${formatDuration(totalMs)}</span>
    </div>
    <div class="activity-strip__list">
      ${chips}
      ${hidden > 0 ? `<button type="button" class="activity-chip activity-chip--more" data-action="day-mode" data-value="list">${icon('list', { size: 12 })}Ещё ${hidden}</button>` : ''}
    </div>
  </div>`;
}

function renderCategoryFilter(state) {
  const categories = (state.settings?.categories || []).filter((category) => (
    (state.data.entries || []).some((entry) => entry.categoryId === category.id)
  ));
  if (!categories.length) return '';
  const active = state.ui?.dayCategoryId || 'all';
  return `<div class="day-filter">
    <button type="button" class="chip-filter ${active === 'all' ? 'is-active' : ''}" data-action="day-filter" data-value="all">Все</button>
    ${categories.map((category) => `<button type="button" class="chip-filter ${active === category.id ? 'is-active' : ''} ${categoryClass(category.color)}" data-action="day-filter" data-value="${esc(category.id)}"><span class="dot"></span>${esc(category.name)}</button>`).join('')}
  </div>`;
}

export function renderDay(state) {
  const dayKey = state.route.dateKey;
  const now = Date.now();
  const entries = liveEntries(state, now);
  const summary = daySummary(entries, dayKey, state.settings?.categories || [], now);
  const prev = addDays(dayKey, -1);
  const next = addDays(dayKey, 1);
  const today = todayKey();
  const tools = `${segmented([
    { label: 'День', href: `#/day/${dayKey}`, active: true },
    { label: 'Неделя', href: `#/week/${dayKey}`, active: false }
  ])}${dateNav({ prev: `#/day/${prev}`, next: `#/day/${next}`, today: `#/day/${today}` })}`;
  const todayChip = isToday(dayKey, now) ? '<span class="today-chip">сегодня</span>' : '';
  const subtitle = summary.count
    ? `${formatCount(summary.count, 'запись', 'записи', 'записей')} · ${formatDuration(summary.totalMs)}`
    : 'Пока нет записей';
  const header = pageHead({
    eyebrow: `${formatWeekdayLong(dayKey)} ${todayChip}`,
    title: esc(formatDayLong(dayKey)),
    subtitle,
    tools
  });
  const dayMode = state.settings?.ui?.dayMode === 'list' ? 'list' : 'timeline';
  const timelineZoom = timelineHourHeight(state);
  const density = state.settings?.ui?.density === 'compact' ? 'is-dense' : state.settings?.ui?.density === 'cozy' ? 'is-cozy' : '';
  const recordingNote = state.provider && !state.provider.available && state.settings?.tracking?.enabled
    ? `<div class="inline-note">${icon('info', { size: 14 })} Активные окна недоступны — время записывается как «Работа за компьютером». <a href="#/settings">Настроить</a></div>`
    : '';
  return {
    html: `<div class="day-view view ${density}" data-view="day">
      ${header}
      ${state.data.error ? `<div class="error-banner">${icon('alert', { size: 15 })} ${esc(state.data.error)} <button type="button" class="link" data-action="retry-data">Повторить</button></div>` : ''}
      <div class="day-layout">
        <section class="card timeline-card">
          <div class="card-toolbar">
            <div class="card-title">${icon('activity', { size: 15 })} ${dayMode === 'list' ? 'Записи дня' : 'Лента дня'}</div>
            <div class="toolbar-actions">
              <div class="segmented segmented--sm day-mode" role="group" aria-label="Вид дня">
                <button type="button" class="seg-btn ${dayMode === 'timeline' ? 'is-active' : ''}" data-action="day-mode" data-value="timeline" aria-pressed="${dayMode === 'timeline'}">${icon('activity', { size: 13 })}Лента</button>
                <button type="button" class="seg-btn ${dayMode === 'list' ? 'is-active' : ''}" data-action="day-mode" data-value="list" aria-pressed="${dayMode === 'list'}">${icon('list', { size: 13 })}Список</button>
              </div>
              ${dayMode === 'timeline' && isToday(dayKey, now) ? `<button type="button" class="btn btn-ghost btn-sm" data-action="timeline-now" title="Перейти к текущему времени">${icon('clock', { size: 13 })}Сейчас</button>` : ''}
              ${dayMode === 'timeline' ? `<div class="timeline-zoom" role="group" aria-label="Масштаб ленты">
                <button type="button" class="icon-btn timeline-zoom__btn" data-action="timeline-zoom" data-delta="-8" title="Уменьшить масштаб ленты" aria-label="Уменьшить масштаб ленты">${icon('minus', { size: 13 })}</button>
                <button type="button" class="timeline-zoom__value" data-action="timeline-zoom" data-delta="0" title="Сбросить масштаб">${timelineZoom}<span>px</span></button>
                <button type="button" class="icon-btn timeline-zoom__btn" data-action="timeline-zoom" data-delta="8" title="Увеличить масштаб ленты" aria-label="Увеличить масштаб ленты">${icon('plus', { size: 13 })}</button>
              </div>` : ''}
              <button type="button" class="btn btn-ghost btn-sm" data-action="manual-start">${icon('play', { size: 14 })}Задача</button>
              <button type="button" class="btn btn-secondary btn-sm" data-action="new-entry">${icon('plus', { size: 14 })}Запись</button>
            </div>
          </div>
          ${recordingNote}
          ${renderCategoryFilter(state)}
          ${dayMode === 'list' ? renderDayList(state, now, dayKey) : `${renderActivityStrip(state, entries, now, dayKey)}${renderTimeline(state, summary, now, dayKey)}`}
        </section>
        <aside class="day-side">
          ${renderDayCard(summary, state, entries)}
          ${renderFocusCard(summary)}
          ${renderDistractions(summary, state.settings?.categories || [])}
          ${renderScheduleMini(state, dayKey, now)}
        </aside>
      </div>
    </div>`,
    afterRender(root) {
      const scroll = root.querySelector('.timeline__scroll');
      if (!scroll) return;
      if (state.data.loadedKey !== `day:${dayKey}`) return;
      if (lastAutoScrollKey === dayKey && scroll.scrollTop !== 0) return;
      lastAutoScrollKey = dayKey;
      const hourHeight = timelineHourHeight(state);
      const items = layoutBlocks(liveEntries(state, now), dayKey, now, state, hourHeight);
      const earliest = items.length ? Math.min(...items.map((item) => item.startMin)) : 8 * 60;
      const targetMinute = Math.max(0, earliest - 45);
      scroll.scrollTop = targetMinute * (hourHeight / 60);
    }
  };
}
