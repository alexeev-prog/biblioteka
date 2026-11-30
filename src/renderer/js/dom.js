import {
  durationParts,
  esc,
  formatCount,
  formatDuration,
  formatPercent,
  pluralRu,
  truncate
} from '../../shared/format.js';
import { CATEGORY_COLORS, COLOR_KEYS } from '../../shared/categories.js';
import { icon } from './icons.js';

export { esc, formatDuration, formatCount, formatPercent, pluralRu, truncate };

export function normalizeColor(color) {
  return COLOR_KEYS.includes(color) ? color : 'slate';
}

export function categoryClass(color) {
  return `c-${normalizeColor(color)}`;
}

export function categoryHex(color) {
  return CATEGORY_COLORS[normalizeColor(color)]?.hex || CATEGORY_COLORS.slate.hex;
}

export function bigDuration(ms) {
  const value = Number(ms) || 0;
  if (value < 30_000) {
    return '<span class="big-time__num">0</span><span class="big-time__unit">мин</span>';
  }
  const { hours, minutes } = durationParts(value);
  if (!hours) return `<span class="big-time__num">${minutes}</span><span class="big-time__unit">мин</span>`;
  return `<span class="big-time__num">${hours}</span><span class="big-time__unit">ч</span>${minutes ? `<span class="big-time__num">${minutes}</span><span class="big-time__unit">мин</span>` : ''}`;
}

export function stackBar(byCategory, total, options = {}) {
  const items = (byCategory || []).filter((item) => item.ms > 0);
  const className = options.className || 'stack-bar';
  if (!items.length || !total) {
    return `<div class="${className} is-empty" aria-hidden="true"><span></span></div>`;
  }
  return `<div class="${className}" aria-hidden="true">${items.map((item) => (
    `<span class="${categoryClass(item.color)}" style="flex:${Math.max(1, item.ms)} 1 0" title="${esc(item.name)} · ${formatDuration(item.ms)}"></span>`
  )).join('')}</div>`;
}

export function categoryChips(byCategory, options = {}) {
  const items = (byCategory || []).filter((item) => item.ms > 0);
  if (!items.length) return '';
  const max = options.max || 8;
  return `<div class="category-chips">${items.slice(0, max).map((item) => `
    <a class="cat-chip ${categoryClass(item.color)}" href="#/journal" data-action="journal-category" data-category-id="${esc(item.id)}" title="Показать записи категории «${esc(item.name)}»">
      <span class="dot"></span>
      <span class="cat-chip__name">${esc(item.name)}</span>
      <span class="cat-chip__time">${formatDuration(item.ms)}</span>
    </a>`).join('')}</div>`;
}

export function segmented(items, className = '') {
  return `<div class="segmented ${className}" role="tablist">${items.map((item) => {
    const tag = item.href ? 'a' : 'button';
    const attrs = item.href
      ? `href="${esc(item.href)}"`
      : `type="button" ${item.action ? `data-action="${esc(item.action)}" data-value="${esc(item.value ?? '')}"` : ''}`;
    return `<${tag} class="seg-btn ${item.active ? 'is-active' : ''}" ${attrs} ${item.active ? 'aria-current="page"' : ''}>${esc(item.label)}</${tag}>`;
  }).join('')}</div>`;
}

export function dateNav({ prev, next, today, label = 'Сегодня', labelTitle = 'Перейти к сегодняшнему дню' }) {
  return `<div class="date-nav">
    <a class="icon-btn" href="${esc(prev)}" aria-label="Предыдущий период" title="Предыдущий период">${icon('chevron-left', { size: 17 })}</a>
    <a class="btn btn-ghost btn-sm" href="${esc(today)}" title="${esc(labelTitle)}">${esc(label)}</a>
    <a class="icon-btn" href="${esc(next)}" aria-label="Следующий период" title="Следующий период">${icon('chevron-right', { size: 17 })}</a>
  </div>`;
}

export function pageHead({ eyebrow = '', title = '', subtitle = '', tools = '', className = '' }) {
  return `<header class="page-head ${className}">
    <div class="page-heading">
      ${eyebrow ? `<div class="page-eyebrow">${eyebrow}</div>` : ''}
      <h1 class="page-title">${title}</h1>
      ${subtitle ? `<p class="page-sub">${subtitle}</p>` : ''}
    </div>
    ${tools ? `<div class="page-tools">${tools}</div>` : ''}
  </header>`;
}

export function emptyState({ title, text = '', action = '', art = '', className = '' }) {
  return `<div class="empty-state ${className}">
    ${art}
    <div class="empty-state__copy">
      <h3>${esc(title)}</h3>
      ${text ? `<p>${esc(text)}</p>` : ''}
      ${action}
    </div>
  </div>`;
}

export function sectionTitle(title, aside = '') {
  return `<div class="card-head"><div class="card-title">${title}</div>${aside}</div>`;
}

export function linkButton({ href, label, iconName = null, className = 'btn btn-ghost btn-sm' }) {
  return `<a class="${className}" href="${esc(href)}">${iconName ? icon(iconName, { size: 16 }) : ''}${esc(label)}</a>`;
}

export function categoryOptions(categories, selectedId) {
  return (categories || []).map((category) => (
    `<option value="${esc(category.id)}" ${category.id === selectedId ? 'selected' : ''}>${esc(category.name)}</option>`
  )).join('');
}

export function categoryChoices(categories, selectedId, name = 'category') {
  return `<div class="category-picker">${(categories || []).map((category) => `
    <label class="category-choice ${categoryClass(category.color)}">
      <input type="radio" name="${esc(name)}" value="${esc(category.id)}" ${category.id === selectedId ? 'checked' : ''}>
      <span class="dot"></span>
      <span>${esc(category.name)}</span>
    </label>`).join('')}</div>`;
}

export function sourceLabel(source) {
  return source === 'auto' ? 'Автоматически' : source === 'import' ? 'Импорт' : 'Вручную';
}

export function statusDots() {
  return '';
}
