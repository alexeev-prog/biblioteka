import { api } from '../api.js';
import { state } from '../state.js';
import { categoryChoices, esc } from '../dom.js';
import { errorMessage } from './errors.js';
import { confirmDialog, openModal } from './modal.js';
import { showToast } from './toast.js';
import { isValidDayKey, todayKey, weekdayIso, WEEKDAYS_SHORT } from '../../../shared/date.js';

const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240];
const REMINDERS = [0, 5, 10, 15, 30, 60, 120];

function defaultStartTime(dateKey) {
  if (dateKey !== todayKey()) return '10:00';
  const now = new Date();
  const minutes = now.getHours() * 60 + now.getMinutes();
  const rounded = Math.min(23 * 60 + 30, Math.ceil((minutes + 15) / 15) * 15);
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

function selectOptions(values, selected, format) {
  const all = values.includes(selected) ? values : [...values, selected].sort((a, b) => a - b);
  return all.map((value) => `<option value="${value}" ${value === selected ? 'selected' : ''}>${format(value)}</option>`).join('');
}

function recurrenceFields(event, startDate) {
  const recurrence = event?.recurrence || { freq: 'none', interval: 1, weekdays: [], until: null };
  const selectedWeekdays = recurrence.weekdays?.length ? recurrence.weekdays : [weekdayIso(startDate)];
  return `
    <div class="field-row">
      <label class="field">
        <span>Повторение</span>
        <select name="recurrenceFreq">
          <option value="none" ${recurrence.freq === 'none' ? 'selected' : ''}>Не повторять</option>
          <option value="daily" ${recurrence.freq === 'daily' ? 'selected' : ''}>Каждый день</option>
          <option value="weekly" ${recurrence.freq === 'weekly' ? 'selected' : ''}>По неделям</option>
          <option value="monthly" ${recurrence.freq === 'monthly' ? 'selected' : ''}>По месяцам</option>
        </select>
      </label>
      <label class="field" data-recur="interval">
        <span>Интервал</span>
        <input type="number" name="interval" min="1" max="30" value="${Number(recurrence.interval) || 1}">
      </label>
    </div>
    <div class="field" data-recur="weekly">
      <span>Дни недели</span>
      <div class="weekday-picker">
        ${WEEKDAYS_SHORT.map((label, index) => {
          const value = index + 1;
          return `<label class="weekday-choice">
            <input type="checkbox" name="weekdays" value="${value}" ${selectedWeekdays.includes(value) ? 'checked' : ''}>
            <span>${label}</span>
          </label>`;
        }).join('')}
      </div>
    </div>
    <label class="field" data-recur="until">
      <span>Повторять до (необязательно)</span>
      <input type="date" name="until" value="${esc(recurrence.until || '')}">
    </label>`;
}

export function openScheduleEditor(options = {}) {
  const event = options.event || null;
  const startDate = event?.startDate || (isValidDayKey(options.dateKey) ? options.dateKey : todayKey());
  const categories = state.settings?.categories || [];
  const categoryId = event?.categoryId || 'other';
  const durationMin = Number(event?.durationMin) || 60;
  const reminderMin = Number.isFinite(Number(event?.reminderMin)) ? Number(event.reminderMin) : 10;
  const content = `<form class="form" data-form="schedule" novalidate>
    <label class="field">
      <span>Название</span>
      <input type="text" name="title" maxlength="160" value="${esc(event?.title || '')}" placeholder="Например, встреча по бюджету" data-autofocus>
    </label>
    <div class="field">
      <span>Категория</span>
      ${categoryChoices(categories, categoryId)}
    </div>
    <div class="field-row field-row--three">
      <label class="field"><span>Дата</span><input type="date" name="date" value="${esc(startDate)}"></label>
      <label class="field"><span>Начало</span><input type="time" name="start" step="300" value="${esc(event?.startTime || defaultStartTime(startDate))}"></label>
      <label class="field"><span>Длительность</span>
        <select name="duration">${selectOptions(DURATIONS, durationMin, (value) => {
          if (value < 60) return `${value} минут`;
          if (value === 60) return '1 час';
          if (value === 90) return '1,5 часа';
          if (value === 120) return '2 часа';
          return `${value / 60} ч`;
        })}</select>
      </label>
    </div>
    <label class="field">
      <span>Напоминание</span>
      <select name="reminder">${selectOptions(REMINDERS, reminderMin, (value) => {
        if (value === 0) return 'В момент начала';
        if (value === 60) return 'За 1 час';
        if (value === 120) return 'За 2 часа';
        return `За ${value} минут`;
      })}</select>
    </label>
    ${recurrenceFields(event, startDate)}
    <label class="field">
      <span>Заметка</span>
      <textarea name="note" rows="3" maxlength="2000" placeholder="Повестка, ссылка, следующий шаг">${esc(event?.note || '')}</textarea>
    </label>
    ${event?.recurrence?.freq && event.recurrence.freq !== 'none' ? '<p class="settings-note">Это повторяющееся событие. Изменения применятся ко всей серии.</p>' : ''}
  </form>`;

  const actions = [];
  if (event) {
    actions.push({
      label: 'Удалить',
      kind: 'ghost',
      onClick: ({ close }) => {
        close();
        confirmDialog({
          title: 'Удалить событие?',
          message: event.recurrence?.freq && event.recurrence.freq !== 'none'
            ? 'Все повторения этого события будут удалены из расписания.'
            : 'Событие будет удалено из расписания.',
          confirmLabel: 'Удалить',
          onConfirm: async () => {
            try {
              await api.schedule.remove({ id: event.id });
              await options.onChanged?.();
              showToast('Событие удалено', { kind: 'success' });
            } catch (error) {
              showToast(errorMessage(error), { kind: 'error' });
            }
          }
        });
      }
    });
  }
  actions.push({ label: 'Отмена', kind: 'secondary', onClick: ({ close }) => close() });
  actions.push({
    label: event ? 'Сохранить' : 'Создать',
    kind: 'primary',
    onClick: async (modal) => {
      const root = modal.root;
      const title = root.querySelector('[name="title"]').value.trim();
      if (!title) throw new Error('Укажите название события');
      const date = root.querySelector('[name="date"]').value;
      const start = root.querySelector('[name="start"]').value;
      if (!isValidDayKey(date)) throw new Error('Выберите дату события');
      if (!start) throw new Error('Укажите время начала');
      const categoryValue = root.querySelector('input[name="category"]:checked')?.value || 'other';
      const durationValue = Math.max(5, Number(root.querySelector('[name="duration"]').value) || 60);
      const reminderValue = Number(root.querySelector('[name="reminder"]').value) || 0;
      const freq = root.querySelector('[name="recurrenceFreq"]').value;
      const interval = Math.max(1, Math.min(30, Number(root.querySelector('[name="interval"]').value) || 1));
      const until = root.querySelector('[name="until"]').value;
      const weekdays = [...root.querySelectorAll('input[name="weekdays"]:checked')].map((input) => Number(input.value));
      if (freq === 'weekly' && !weekdays.length) throw new Error('Выберите хотя бы один день недели');
      if (until && until < date) throw new Error('Дата окончания повторения раньше начала');
      const payload = {
        title,
        categoryId: categoryValue,
        startDate: date,
        startTime: start,
        durationMin: durationValue,
        reminderMin: reminderValue,
        note: root.querySelector('[name="note"]').value,
        recurrence: freq === 'none'
          ? { freq: 'none', interval: 1, weekdays: [], until: null }
          : { freq, interval, weekdays: freq === 'weekly' ? weekdays : [], until: until || null }
      };
      modal.setBusy(true);
      try {
        if (event) await api.schedule.update({ id: event.id, patch: payload });
        else await api.schedule.add(payload);
        modal.close();
        await options.onChanged?.();
        showToast(event ? 'Событие обновлено' : 'Событие добавлено', { kind: 'success' });
      } catch (error) {
        throw new Error(errorMessage(error));
      }
    }
  });

  return openModal({
    title: event ? 'Изменить событие' : 'Новое событие',
    subtitle: 'Расписание и напоминания останутся на этом компьютере',
    content,
    actions,
    size: 'lg',
    onMount: (modal) => {
      const root = modal.root;
      const freqSelect = root.querySelector('[name="recurrenceFreq"]');
      const intervalField = root.querySelector('[data-recur="interval"]');
      const weeklyField = root.querySelector('[data-recur="weekly"]');
      const untilField = root.querySelector('[data-recur="until"]');
      const sync = () => {
        const freq = freqSelect.value;
        intervalField?.classList.toggle('hidden', freq === 'none');
        weeklyField?.classList.toggle('hidden', freq !== 'weekly');
        untilField?.classList.toggle('hidden', freq === 'none');
      };
      freqSelect?.addEventListener('change', sync);
      sync();
    }
  });
}
