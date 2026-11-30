import { formatTime, todayKey } from '../../../shared/date.js';
import { formatDuration, formatTimer } from '../../../shared/format.js';
import { getCategory } from '../../../shared/categories.js';
import { categoryClass, esc } from '../dom.js';
import { icon } from '../icons.js';
import { mascot } from '../mascot.js';

const PRESETS = [25, 45, 60, 90, 0];
const RADIUS = 96;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function presetLabel(value) {
  return value === 0 ? '∞' : `${value}`;
}

function focusRing(focus, now) {
  const total = focus.endsAt ? Math.max(1, focus.endsAt - focus.startedAt) : null;
  const remaining = focus.endsAt ? Math.max(0, focus.endsAt - now) : null;
  const elapsed = Math.max(0, now - focus.startedAt);
  const fraction = total ? Math.max(0, Math.min(1, remaining / total)) : 1;
  const offset = CIRCUMFERENCE * (1 - fraction);
  return `<div class="focus-ring">
    <svg viewBox="0 0 240 240" aria-hidden="true">
      <circle class="focus-ring__track" cx="120" cy="120" r="${RADIUS}"></circle>
      <circle class="focus-ring__progress" cx="120" cy="120" r="${RADIUS}"
        stroke-dasharray="${CIRCUMFERENCE.toFixed(2)}"
        stroke-dashoffset="${offset.toFixed(2)}"
        data-focus-progress
        data-circumference="${CIRCUMFERENCE.toFixed(2)}"
        data-started-at="${focus.startedAt}"
        data-ends-at="${focus.endsAt || ''}"
        data-total="${total || ''}"></circle>
    </svg>
    <div class="focus-ring__inner">
      <div class="focus-timer" data-live-focus>${formatTimer(focus.endsAt ? remaining : elapsed)}</div>
      <div class="focus-timer-label" data-live-focus-label>${focus.endsAt ? 'осталось' : 'прошло'}</div>
    </div>
  </div>`;
}

export function renderFocus(state) {
  const focus = state.focus || { active: false };
  const now = Date.now();
  const header = `<header class="focus-head">
    <a class="focus-back" href="#/day/${todayKey()}">${icon('arrow-left', { size: 15 })} К рабочему дню</a>
    <div class="focus-brand">
      <svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#15181b"></rect><path d="M10 7h12v18l-6-4.4L10 25Z" fill="#8de24d"></path></svg>
      biblioteka
    </div>
    ${focus.active ? `<button type="button" class="btn btn-ghost btn-sm" data-action="focus-stop">Завершить</button>` : '<span style="width:94px"></span>'}
  </header>`;

  if (focus.active) {
    const category = getCategory(state.settings?.categories || [], focus.categoryId) || { name: 'Другое', color: 'slate' };
    return {
      html: `<div class="focus-view view" data-view="focus">
        ${header}
        <main class="focus-main">
          ${focusRing(focus, now)}
          <h1 class="focus-task">${esc(focus.title || 'Фокус')}</h1>
          <div class="focus-meta">
            <span class="dot ${categoryClass(category.color)}"></span>
            <span>${esc(category.name)}</span>
            <span>·</span>
            <span>с ${formatTime(focus.startedAt)}</span>
            <span>·</span>
            <span>${focus.switches} ${focus.switches === 1 ? 'переключение' : focus.switches >= 2 && focus.switches <= 4 ? 'переключения' : 'переключений'}</span>
          </div>
          <div class="focus-actions">
            <button type="button" class="btn btn-primary" data-action="focus-stop">${icon('square', { size: 12 })}Завершить фокус</button>
            <a class="btn btn-secondary" href="#/day/${todayKey()}">Свернуть</a>
          </div>
          <p class="focus-note">${icon('bell-off', { size: 13 })} Biblioteka не будет присылать уведомления во время фокуса</p>
        </main>
      </div>`
    };
  }

  const last = focus.lastCompleted;
  const defaultMinutes = PRESETS.includes(Number(state.settings?.focus?.defaultMinutes))
    ? Number(state.settings.focus.defaultMinutes)
    : 25;
  const categories = state.settings?.categories || [];
  return {
    html: `<div class="focus-view view" data-view="focus">
      ${header}
      <main class="focus-main">
        <div class="focus-start">
          ${mascot({ size: 120 })}
          <h1>Соберитесь с мыслями</h1>
          <p>Выберите длительность и задачу. Уведомления Biblioteka подождут, а запись активности продолжится.</p>
          <form class="focus-form" data-form="focus-start">
            <div class="focus-presets" role="group" aria-label="Длительность фокуса">
              ${PRESETS.map((value) => `<button type="button" class="focus-preset ${value === defaultMinutes ? 'is-selected' : ''}" data-action="focus-preset" data-value="${value}" aria-pressed="${value === defaultMinutes}">${presetLabel(value)}${value === 0 ? '' : ' мин'}</button>`).join('')}
            </div>
            <input type="hidden" name="minutes" value="${defaultMinutes}">
            <label class="field">
              <span>Над чем работаете?</span>
              <input type="text" name="title" maxlength="120" placeholder="Например, отчёт за ноябрь">
            </label>
            <label class="field">
              <span>Категория</span>
              <select name="categoryId">
                ${categories.map((category) => `<option value="${esc(category.id)}" ${category.id === 'other' ? 'selected' : ''}>${esc(category.name)}</option>`).join('')}
              </select>
            </label>
            <button type="submit" class="btn btn-primary">${icon('target', { size: 16 })}Начать фокус</button>
          </form>
          ${last ? `<p class="focus-last">Прошлый фокус: <strong>${esc(last.title || 'Фокус')}</strong> · ${formatDuration(last.elapsedMs)} · ${last.switches} переключений</p>` : ''}
        </div>
      </main>
    </div>`
  };
}
