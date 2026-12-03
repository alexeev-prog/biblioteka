import { api } from '../api.js';
import { state } from '../state.js';
import {
  clockToMs,
  formatTime,
  isValidDayKey,
  toDayKey,
  todayKey
} from '../../../shared/date.js';
import { formatDuration, formatTimeRange } from '../../../shared/format.js';
import { categoryChoices, esc } from '../dom.js';
import { errorMessage } from './errors.js';
import { openModal } from './modal.js';
import { showToast } from './toast.js';

function pad(value) {
  return String(value).padStart(2, '0');
}

function minutesToClock(minutes) {
  const value = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
  return `${pad(Math.floor(value / 60))}:${pad(value % 60)}`;
}

function isRunning(entry) {
  if (!entry) return false;
  return state.tracking?.currentEntryId === entry.id || state.tracking?.manual?.id === entry.id;
}

function projectChoices(projects, selectedId) {
  return `<select name="projectId">
    <option value="">Без проекта</option>
    ${(projects || []).map((project) => `<option value="${esc(project.id)}" ${project.id === selectedId ? 'selected' : ''}>${esc(project.name)}</option>`).join('')}
  </select>`;
}

function defaultForm({ entry, dateKey, hour }) {
  if (entry) {
    return {
      title: entry.title,
      categoryId: entry.categoryId,
      projectId: entry.projectId || '',
      date: toDayKey(entry.start),
      start: formatTime(entry.start),
      end: formatTime(entry.end),
      note: entry.note || ''
    };
  }
  const day = isValidDayKey(dateKey) ? dateKey : todayKey();
  const today = todayKey();
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  let endMinutes = nowMinutes - (nowMinutes % 5);
  if (endMinutes < 5) endMinutes = Math.max(1, nowMinutes);
  let startMinutes = Math.max(0, endMinutes - 60);
  if (day !== today) return { title: '', categoryId: 'other', date: day, start: '09:00', end: '10:00', note: '' };
  const requestedHour = Number(hour);
  if (Number.isFinite(requestedHour) && requestedHour >= 0 && requestedHour < 24) {
    const requestedStart = requestedHour * 60;
    if (requestedStart + 5 < nowMinutes) {
      startMinutes = requestedStart;
      endMinutes = Math.min(requestedStart + 60, nowMinutes);
      if (endMinutes <= startMinutes) endMinutes = startMinutes + 15;
    }
  }
  if (endMinutes <= startMinutes) endMinutes = Math.min(23 * 60 + 59, startMinutes + 30);
  return {
    title: '',
    categoryId: state.tracking?.currentCategoryId || 'other',
    projectId: '',
    date: day,
    start: minutesToClock(startMinutes),
    end: minutesToClock(endMinutes),
    note: ''
  };
}

function computeTimes(date, start, end) {
  if (!isValidDayKey(date)) throw new Error('Выберите дату записи');
  const startMs = clockToMs(date, start);
  let endMs = clockToMs(date, end);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) throw new Error('Укажите время начала и окончания');
  let nextDay = false;
  if (endMs <= startMs) {
    endMs += 86_400_000;
    nextDay = true;
  }
  return { startMs, endMs, nextDay };
}

export function openEntryEditor(options = {}) {
  const entry = options.entry || null;
  const running = isRunning(entry);
  const form = defaultForm({ entry, dateKey: options.dateKey, hour: options.hour });
  const title = entry ? 'Изменить запись' : 'Новая запись';
  const subtitle = entry ? formatTimeRange(entry.start, entry.end) : 'Добавьте то, что не попало в автоматическую запись';
  const content = `<form class="form" data-form="entry" novalidate>
    <label class="field">
      <span>Название</span>
      <input type="text" name="title" maxlength="160" value="${esc(form.title)}" placeholder="Например, собрал отчёт за ноябрь" data-autofocus>
    </label>
    <div class="field">
      <span>Категория</span>
      ${categoryChoices(state.settings?.categories || [], form.categoryId)}
    </div>
    <label class="field">
      <span>Проект</span>
      ${projectChoices(state.projects || [], form.projectId)}
    </label>
    <div class="field-row field-row--three">
      <label class="field"><span>Дата</span><input type="date" name="date" value="${esc(form.date)}" ${running ? 'disabled' : ''}></label>
      <label class="field"><span>Начало</span><input type="time" name="start" value="${esc(form.start)}" ${running ? 'disabled' : ''}></label>
      <label class="field"><span>Окончание</span><input type="time" name="end" value="${esc(form.end)}" ${running ? 'disabled' : ''}></label>
    </div>
    <p class="field-hint" data-entry-duration></p>
    <label class="field">
      <span>Заметка</span>
      <textarea name="note" maxlength="4000" rows="3" placeholder="Детали, ссылки, следующий шаг">${esc(form.note)}</textarea>
    </label>
    ${running ? '<p class="settings-note">Время этой записи обновляется автоматически, пока идёт запись. Название, категорию и заметку можно изменить.</p>' : ''}
  </form>`;

  const actions = [];
  if (entry) {
    actions.push({
      label: 'Удалить',
      kind: 'ghost',
      onClick: async (modal) => {
        modal.close();
        try {
          await api.entries.remove({ id: entry.id, dayKey: entry.dayKey || toDayKey(entry.start) });
          await options.onChanged?.();
          showToast('Запись удалена', {
            kind: 'success',
            action: {
              label: 'Отменить',
              onClick: async () => {
                try {
                  await api.entries.restore(entry);
                  await options.onChanged?.();
                  showToast('Запись восстановлена', { kind: 'success' });
                } catch (error) {
                  showToast(errorMessage(error), { kind: 'error' });
                }
              }
            }
          });
        } catch (error) {
          showToast(errorMessage(error), { kind: 'error' });
        }
      }
    });
  }
  actions.push({ label: 'Отмена', kind: 'secondary', onClick: ({ close }) => close() });
  actions.push({
    label: entry ? 'Сохранить' : 'Добавить',
    kind: 'primary',
    onClick: async (modal) => {
      const root = modal.root;
      const titleValue = root.querySelector('[name="title"]').value.trim();
      if (!titleValue) throw new Error('Укажите название записи');
      const categoryId = root.querySelector('input[name="category"]:checked')?.value || 'other';
      const projectId = root.querySelector('[name="projectId"]')?.value || '';
      const note = root.querySelector('[name="note"]').value;
      const date = root.querySelector('[name="date"]').value;
      const start = root.querySelector('[name="start"]').value;
      const end = root.querySelector('[name="end"]').value;
      try {
        if (running) {
          await api.entries.update({
            id: entry.id,
            dayKey: entry.dayKey || toDayKey(entry.start),
            patch: { title: titleValue, categoryId, projectId, note }
          });
        } else {
          const { startMs, endMs } = computeTimes(date, start, end);
          const now = Date.now();
          if (endMs > now + 2 * 60_000) throw new Error('Окончание записи не может быть в будущем');
          if (startMs > now + 2 * 60_000) throw new Error('Запись не может начинаться в будущем');
          if (endMs - startMs > 86_400_000) throw new Error('Запись не может длиться больше 24 часов');
          const payload = {
            title: titleValue,
            categoryId,
            projectId,
            start: startMs,
            end: endMs,
            note
          };
          if (entry) {
            await api.entries.update({
              id: entry.id,
              dayKey: entry.dayKey || toDayKey(entry.start),
              patch: payload
            });
          } else {
            await api.entries.add(payload);
          }
        }
        modal.close();
        await options.onChanged?.();
        showToast(entry ? 'Запись обновлена' : 'Запись добавлена', { kind: 'success' });
      } catch (error) {
        throw new Error(errorMessage(error));
      }
    }
  });

  return openModal({
    title,
    subtitle,
    content,
    actions,
    size: 'md',
    onMount: (modal) => {
      const root = modal.root;
      const hint = root.querySelector('[data-entry-duration]');
      const dateInput = root.querySelector('[name="date"]');
      const startInput = root.querySelector('[name="start"]');
      const endInput = root.querySelector('[name="end"]');
      const updateHint = () => {
        if (!hint) return;
        if (running) {
          hint.textContent = 'Запись продолжается. Время обновится само.';
          return;
        }
        try {
          const { startMs, endMs, nextDay } = computeTimes(dateInput.value, startInput.value, endInput.value);
          const duration = formatDuration(endMs - startMs);
          hint.textContent = nextDay
            ? `Окончание на следующий день · ${duration}`
            : `Длительность: ${duration}`;
          hint.style.color = '';
        } catch (error) {
          hint.textContent = error.message;
          hint.style.color = 'var(--danger)';
        }
      };
      updateHint();
      [dateInput, startInput, endInput].forEach((input) => input?.addEventListener('input', updateHint));
      root.querySelector('[name="title"]')?.addEventListener('input', () => modal.setError(''));
    }
  });
}
