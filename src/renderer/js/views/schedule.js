import {
  addDays,
  addMonths,
  formatDayLong,
  formatMonthYear,
  formatTime,
  formatWeekdayLong,
  formatWeekdayShort,
  isSameMonth,
  isToday,
  monthEnd,
  monthStart,
  startOfWeek,
  todayKey
} from '../../../shared/date.js';
import { WEEKDAYS_SHORT } from '../../../shared/date.js';
import { describeRecurrence, describeReminder, expandOccurrences, occurrencesForDay } from '../../../shared/recurrence.js';
import { formatCount, formatDuration } from '../../../shared/format.js';
import {
  categoryClass,
  dateNav,
  esc,
  pageHead
} from '../dom.js';
import { getCategory } from '../../../shared/categories.js';
import { icon } from '../icons.js';
import { mascot } from '../mascot.js';

function occurrencesMap(events, fromKey, toKey) {
  const map = new Map();
  for (const event of events || []) {
    for (const occurrence of expandOccurrences(event, fromKey, toKey, { limit: 500 })) {
      if (!map.has(occurrence.dateKey)) map.set(occurrence.dateKey, []);
      map.get(occurrence.dateKey).push(occurrence);
    }
  }
  for (const list of map.values()) list.sort((a, b) => a.startMs - b.startMs);
  return map;
}

function renderCalendar(state, anchor, selectedKey, now) {
  const monthStartKey = monthStart(anchor);
  const start = startOfWeek(monthStartKey);
  const cells = Array.from({ length: 42 }, (_, index) => addDays(start, index));
  const events = state.data.scheduleLoaded ? state.data.schedule : [];
  const map = occurrencesMap(events, cells[0], cells[cells.length - 1]);
  const today = todayKey();
  return `<div class="calendar-card card">
    <div class="calendar-head">
      <h2>${esc(formatMonthYear(anchor))}</h2>
      <span class="calendar-month-note">Пн — Вс</span>
    </div>
    <div class="calendar-weekdays">${WEEKDAYS_SHORT.map((day) => `<span>${day}</span>`).join('')}</div>
    <div class="calendar-grid" role="grid" aria-label="Календарь">
      ${cells.map((key) => {
        const occurrences = map.get(key) || [];
        const classes = [
          'calendar-cell',
          !isSameMonth(key, anchor) ? 'is-outside' : '',
          key === today ? 'is-today' : '',
          key === selectedKey ? 'is-selected' : ''
        ].filter(Boolean).join(' ');
        const dots = occurrences.slice(0, 3).map((occurrence) => {
          const category = getCategory(state.settings?.categories || [], occurrence.categoryId) || { color: 'slate' };
          return `<span class="calendar-dot ${categoryClass(category.color)}" title="${esc(occurrence.title)}"></span>`;
        }).join('');
        return `<a class="${classes}" href="#/schedule/${key}" data-day="${key}" role="gridcell" aria-label="${esc(formatDayLong(key))}${occurrences.length ? `, событий: ${occurrences.length}` : ''}">
          <span class="calendar-num">${Number(key.slice(8, 10))}</span>
          <span class="calendar-dots">${dots}${occurrences.length > 3 ? `<span class="calendar-cell__more">+${occurrences.length - 3}</span>` : ''}</span>
        </a>`;
      }).join('')}
    </div>
  </div>`;
}

function renderAgendaItem(occurrence, state, now) {
  const event = (state.data.schedule || []).find((item) => item.id === occurrence.eventId) || occurrence;
  const category = getCategory(state.settings?.categories || [], occurrence.categoryId) || { name: 'Другое', color: 'slate' };
  const isNow = now >= occurrence.startMs && now < occurrence.endMs;
  return `<article class="agenda-item ${isNow ? 'is-now' : ''}">
    <div class="agenda-time">
      <strong>${formatTime(occurrence.startMs)}</strong>
      <span>${formatTime(occurrence.endMs)}</span>
    </div>
    <div class="agenda-main">
      <h3>
        <span class="dot ${categoryClass(category.color)}"></span>
        ${esc(occurrence.title)}
        ${occurrence.recurrence?.freq && occurrence.recurrence.freq !== 'none' ? `<span title="${esc(describeRecurrence(event))}">${icon('repeat', { size: 12 })}</span>` : ''}
        ${isNow ? '<span class="badge badge--accent">сейчас</span>' : ''}
      </h3>
      <div class="agenda-meta">
        <span>${esc(category.name)}</span>
        <span>·</span>
        <span>${formatDuration(occurrence.endMs - occurrence.startMs)}</span>
        <span>·</span>
        <span>${esc(describeReminder(occurrence.reminderMin))}</span>
      </div>
      ${occurrence.note ? `<div class="agenda-note">${esc(occurrence.note)}</div>` : ''}
    </div>
    <div class="agenda-actions">
      <button type="button" class="icon-btn" data-action="edit-event" data-event-id="${esc(occurrence.eventId)}" title="Изменить событие" aria-label="Изменить событие">${icon('pencil', { size: 14 })}</button>
      <button type="button" class="icon-btn icon-btn--danger" data-action="delete-event" data-event-id="${esc(occurrence.eventId)}" title="Удалить событие" aria-label="Удалить событие">${icon('trash', { size: 14 })}</button>
    </div>
  </article>`;
}

function renderUpcoming(state, selectedKey, now) {
  const events = state.data.schedule || [];
  const from = addDays(selectedKey, 1);
  const to = addDays(selectedKey, 31);
  const list = [];
  for (const event of events) {
    for (const occurrence of expandOccurrences(event, from, to, { limit: 80 })) {
      list.push(occurrence);
    }
  }
  list.sort((a, b) => a.startMs - b.startMs);
  const items = list.slice(0, 3);
  if (!items.length) return '';
  return `<div class="agenda-upcoming">
    <h3>Ближайшие</h3>
    ${items.map((occurrence) => `<a class="upcoming-item" href="#/schedule/${occurrence.dateKey}">
      <span class="dot ${categoryClass((getCategory(state.settings?.categories || [], occurrence.categoryId) || { color: 'slate' }).color)}"></span>
      <time>${esc(formatWeekdayShort(occurrence.dateKey))}, ${formatTime(occurrence.startMs)}</time>
      <span>${esc(occurrence.title)}</span>
    </a>`).join('')}
  </div>`;
}

export function renderSchedule(state) {
  const anchor = state.route.dateKey;
  const selected = state.route.dateKey;
  const now = Date.now();
  const monthOccurrences = (() => {
    const events = state.data.schedule || [];
    return events.reduce((sum, event) => sum + expandOccurrences(event, monthStart(anchor), monthEnd(anchor), { limit: 500 }).length, 0);
  })();
  const tools = `${dateNav({
    prev: `#/schedule/${addMonths(anchor, -1)}`,
    next: `#/schedule/${addMonths(anchor, 1)}`,
    today: `#/schedule/${todayKey()}`
  })}
    <button type="button" class="btn btn-secondary btn-sm" data-action="export-open" data-context="schedule" data-from="${monthStart(anchor)}" data-to="${monthEnd(anchor)}">${icon('download', { size: 15 })}Экспорт</button>
    <button type="button" class="btn btn-primary btn-sm" data-action="new-event" data-date="${selected}">${icon('plus', { size: 14 })}Событие</button>`;
  const header = pageHead({
    eyebrow: 'Планирование · напоминания локально',
    title: 'Расписание',
    subtitle: `${esc(formatMonthYear(anchor))} · ${formatCount(monthOccurrences, 'событие', 'события', 'событий')}`,
    tools
  });
  const occurrences = occurrencesForDay(state.data.schedule || [], selected);
  return {
    html: `<div class="schedule-view view" data-view="schedule">
      ${header}
      ${state.data.error ? `<div class="error-banner">${icon('alert', { size: 15 })} ${esc(state.data.error)}</div>` : ''}
      <div class="schedule-layout">
        ${renderCalendar(state, anchor, selected, now)}
        <aside class="agenda-card card">
          <div class="agenda-head">
            <div>
              <h2>${esc(formatDayLong(selected))}</h2>
              <p>${formatWeekdayLong(selected)} · ${formatCount(occurrences.length, 'событие', 'события', 'событий')}</p>
            </div>
            <button type="button" class="icon-btn" data-action="new-event" data-date="${selected}" title="Добавить событие" aria-label="Добавить событие">${icon('plus', { size: 17 })}</button>
          </div>
          ${occurrences.length ? `<div class="agenda-list">${occurrences.map((occurrence) => renderAgendaItem(occurrence, state, now)).join('')}</div>` : `<div class="agenda-empty">
            ${mascot({ size: 106 })}
            <h3>Свободный день</h3>
            <p>Ничего не запланировано. Можно добавить встречу или фокус-сессию.</p>
            <button type="button" class="btn btn-secondary btn-sm" data-action="new-event" data-date="${selected}">${icon('plus', { size: 14 })}Событие</button>
          </div>`}
          ${renderUpcoming(state, selected, now)}
        </aside>
      </div>
    </div>`
  };
}
