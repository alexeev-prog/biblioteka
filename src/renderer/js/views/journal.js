import {
  formatDayLong,
  formatTime,
  formatWeekdayLong,
  humanDay,
  toDayKey,
  todayKey
} from '../../../shared/date.js';
import { getCategory } from '../../../shared/categories.js';
import { formatCount, formatDuration, truncate } from '../../../shared/format.js';
import {
  categoryClass,
  esc,
  pageHead,
  sourceLabel
} from '../dom.js';
import { journalRange } from '../ranges.js';
import { icon } from '../icons.js';
import { mascot } from '../mascot.js';

function matches(entry, filters, categories) {
  if (filters.categoryId !== 'all' && entry.categoryId !== filters.categoryId) return false;
  if (filters.source !== 'all' && entry.source !== filters.source) return false;
  if (filters.projectId !== 'all' && entry.projectId !== filters.projectId) return false;
  const query = filters.query.trim().toLowerCase();
  if (query) {
    const category = getCategory(categories, entry.categoryId);
    const haystack = `${entry.title} ${entry.note || ''} ${entry.app || ''} ${category?.name || ''}`.toLowerCase();
    if (!haystack.includes(query)) return false;
  }
  return true;
}

function groupEntries(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const key = toDayKey(entry.start);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
  return [...groups.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([key, list]) => ({
      key,
      entries: list.sort((a, b) => a.start - b.start),
      totalMs: list.reduce((sum, entry) => sum + Math.max(0, entry.end - entry.start), 0)
    }));
}

function renderRow(entry, state) {
  const category = getCategory(state.settings?.categories || [], entry.categoryId) || { name: 'Другое', color: 'slate' };
  const project = state.projects?.find((item) => item.id === entry.projectId);
  return `<div class="journal-row ${categoryClass(category.color)}" data-entry-row="${esc(entry.id)}">
    <div class="journal-time">${formatTime(entry.start)}<span>${formatTime(entry.end)}</span></div>
    <span class="journal-dot"></span>
    <div class="journal-main">
      <button type="button" class="journal-title" data-action="edit-entry" data-entry-id="${esc(entry.id)}">${esc(entry.title)}</button>
      <div class="journal-meta">
        ${entry.app ? `<span>${esc(entry.app)}</span>` : `<span>${esc(sourceLabel(entry.source))}</span>`}
        ${project ? `<span class="journal-project" style="--project-color:${esc(project.color || 'slate')}">${esc(project.name)}</span>` : ''}
        ${entry.note ? `<span>·</span>${icon('file-text', { size: 11 })}<span>заметка</span>` : ''}
      </div>
    </div>
    <span class="journal-badge"><span class="dot"></span>${esc(category.name)}</span>
    <span class="journal-duration">${formatDuration(entry.end - entry.start)}</span>
    <div class="journal-actions">
      <button type="button" class="icon-btn" data-action="edit-entry" data-entry-id="${esc(entry.id)}" title="Изменить" aria-label="Изменить запись">${icon('pencil', { size: 14 })}</button>
      <button type="button" class="icon-btn icon-btn--danger" data-action="delete-entry" data-entry-id="${esc(entry.id)}" title="Удалить" aria-label="Удалить запись">${icon('trash', { size: 14 })}</button>
    </div>
  </div>`;
}

export function renderJournal(state) {
  const filters = state.ui.journal;
  const categories = state.settings?.categories || [];
  const allEntries = state.data.entries || [];
  const filtered = allEntries
    .filter((entry) => matches(entry, filters, categories))
    .sort((a, b) => b.start - a.start);
  const groups = groupEntries(filtered);
  const visible = [];
  let remaining = Math.max(0, Number(filters.limit) || 120);
  for (const group of groups) {
    if (remaining <= 0) break;
    const list = group.entries.slice(0, remaining);
    visible.push({ ...group, entries: list });
    remaining -= list.length;
  }
  const totalMs = filtered.reduce((sum, entry) => sum + Math.max(0, entry.end - entry.start), 0);
  const range = journalRange(filters.range);
  const tools = `<button type="button" class="btn btn-secondary btn-sm" data-action="export-open" data-context="journal" data-from="${range.fromKey}" data-to="${range.toKey}">${icon('download', { size: 15 })}Выгрузить</button>
    <button type="button" class="btn btn-primary btn-sm" data-action="new-entry">${icon('plus', { size: 14 })}Запись</button>`;
  const header = pageHead({
    eyebrow: 'Архив · только на этом компьютере',
    title: 'Журнал',
    subtitle: filtered.length
      ? `${formatCount(filtered.length, 'запись', 'записи', 'записей')} · ${formatDuration(totalMs)}`
      : 'Записей по выбранным условиям нет',
    tools
  });

  const filtersActive = Boolean(filters.query || filters.categoryId !== 'all' || filters.source !== 'all' || filters.projectId !== 'all');
  const loading = !state.data.loadedKey?.startsWith('journal:') && state.data.loading;
  const projects = state.projects || [];
  const content = loading
    ? `<div class="journal-group"><div class="journal-group__head"><span class="skeleton" style="width:140px;height:12px"></span></div>
        ${Array.from({ length: 6 }, () => '<div class="journal-row"><span class="skeleton" style="width:40px;height:11px"></span><span></span><span class="skeleton" style="width:60%;height:12px"></span><span></span><span></span><span></span></div>').join('')}</div>`
    : visible.length
      ? visible.map((group) => `<section class="journal-group">
          <div class="journal-group__head">
            <div><strong>${esc(humanDay(group.key))}</strong> <span>${esc(formatWeekdayLong(group.key))}, ${esc(formatDayLong(group.key))}</span></div>
            <span class="journal-group__meta">${formatCount(group.entries.length, 'запись', 'записи', 'записей')} · ${formatDuration(group.totalMs)}</span>
          </div>
          ${group.entries.map((entry) => renderRow(entry, state)).join('')}
        </section>`).join('')
      : `<section class="card journal-empty">
          ${mascot({ size: 150 })}
          <div class="empty-state__copy">
            <h3>${filtersActive ? 'Ничего не найдено' : 'Журнал пока пуст'}</h3>
            <p>${filtersActive ? 'Попробуйте изменить запрос или сбросить фильтры.' : 'Здесь появятся записи — автоматические и добавленные вручную.'}</p>
            ${filtersActive
              ? '<button type="button" class="btn btn-secondary" data-action="clear-journal-filters">Сбросить фильтры</button>'
              : `<button type="button" class="btn btn-primary" data-action="new-entry">${icon('plus', { size: 15 })}Добавить запись</button>`}
          </div>
        </section>`;

  return {
    html: `<div class="journal-view view" data-view="journal">
      ${header}
      <div class="filters-bar">
        <div class="search-field">
          ${icon('search', { size: 16 })}
          <input type="search" value="${esc(filters.query)}" placeholder="Найти запись, приложение или заметку" data-filter="query" data-focus-key="journal-search" aria-label="Поиск по журналу">
        </div>
        <select data-filter="category" aria-label="Категория">
          <option value="all">Все категории</option>
          ${categories.map((category) => `<option value="${esc(category.id)}" ${filters.categoryId === category.id ? 'selected' : ''}>${esc(category.name)}</option>`).join('')}
        </select>
        <select data-filter="source" aria-label="Источник">
          <option value="all">Все источники</option>
          <option value="auto" ${filters.source === 'auto' ? 'selected' : ''}>Автоматически</option>
          <option value="manual" ${filters.source === 'manual' ? 'selected' : ''}>Вручную</option>
          <option value="import" ${filters.source === 'import' ? 'selected' : ''}>Импорт</option>
        </select>
        <select data-filter="project" aria-label="Проект">
          <option value="all">Все проекты</option>
          ${projects.map((project) => `<option value="${esc(project.id)}" ${filters.projectId === project.id ? 'selected' : ''}>${esc(project.name)}</option>`).join('')}
        </select>
        <select data-filter="range" aria-label="Период">
          <option value="7" ${filters.range === '7' ? 'selected' : ''}>7 дней</option>
          <option value="30" ${filters.range === '30' ? 'selected' : ''}>30 дней</option>
          <option value="90" ${filters.range === '90' ? 'selected' : ''}>90 дней</option>
          <option value="365" ${filters.range === '365' ? 'selected' : ''}>Год</option>
        </select>
        ${filtersActive ? `<button type="button" class="icon-btn" data-action="clear-journal-filters" title="Сбросить фильтры" aria-label="Сбросить фильтры">${icon('x', { size: 16 })}</button>` : ''}
      </div>
      ${state.data.error ? `<div class="error-banner">${icon('alert', { size: 15 })} ${esc(state.data.error)}</div>` : ''}
      ${filtered.length ? `<div class="journal-summary"><span>Показано ${Math.min(filtered.length, filters.limit)} из ${filtered.length}</span><span>${formatDuration(totalMs)}</span></div>` : ''}
      <div class="journal-groups">${content}</div>
      ${filtered.length > filters.limit ? `<div class="load-more"><button type="button" class="btn btn-secondary" data-action="journal-more">Показать ещё</button></div>` : ''}
    </div>`
  };
}
