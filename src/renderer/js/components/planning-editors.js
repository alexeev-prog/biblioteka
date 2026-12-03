import { api } from '../api.js';
import { state } from '../state.js';
import { CATEGORY_COLORS, COLOR_KEYS } from '../../../shared/categories.js';
import { clockToMs, formatTime, isValidDayKey, todayKey } from '../../../shared/date.js';
import { esc } from '../dom.js';
import { openModal } from './modal.js';
import { showToast } from './toast.js';
import { errorMessage } from './errors.js';

function projectOptions(selectedId) {
  return `<option value="">Без проекта</option>${(state.projects || []).map((project) => `<option value="${esc(project.id)}" ${project.id === selectedId ? 'selected' : ''}>${esc(project.name)}</option>`).join('')}`;
}

function categoryOptions(selectedId) {
  return (state.settings?.categories || []).map((category) => `<option value="${esc(category.id)}" ${category.id === selectedId ? 'selected' : ''}>${esc(category.name)}</option>`).join('');
}

function colorChoices(selected) {
  return `<div class="palette">${COLOR_KEYS.map((key) => `
    <label class="palette-option" style="--swatch:${CATEGORY_COLORS[key].hex}" title="${CATEGORY_COLORS[key].label}">
      <input type="radio" name="color" value="${key}" ${key === selected ? 'checked' : ''} aria-label="${CATEGORY_COLORS[key].label}">
      <span></span>
    </label>`).join('')}</div>`;
}

function hoursValue(minutes) {
  const value = Number(minutes) || 0;
  return value ? String(Math.round((value / 60) * 10) / 10) : '';
}

function parseHours(value) {
  const number = Number(String(value).replace(',', '.'));
  return Number.isFinite(number) ? Math.max(0, Math.round(number * 60)) : 0;
}

export function openProjectEditor({ project = null, onChanged } = {}) {
  const content = `<form class="form" data-form="project" novalidate>
    <label class="field"><span>Название</span><input type="text" name="name" maxlength="80" value="${esc(project?.name || '')}" placeholder="Например, Релиз 3.0" data-autofocus></label>
    <div class="field"><span>Цвет</span>${colorChoices(project?.color || 'teal')}</div>
    <div class="field-row field-row--three">
      <label class="field"><span>Статус</span><select name="status">
        <option value="active" ${project?.status !== 'paused' && project?.status !== 'archived' ? 'selected' : ''}>Активный</option>
        <option value="paused" ${project?.status === 'paused' ? 'selected' : ''}>На паузе</option>
        <option value="archived" ${project?.status === 'archived' ? 'selected' : ''}>В архиве</option>
      </select></label>
      <label class="field"><span>Цель, часов в неделю</span><input type="number" name="targetHours" min="0" max="168" step="0.5" value="${hoursValue(project?.targetMinutes)}" placeholder="10"></label>
      <label class="field"><span>Дедлайн</span><input type="date" name="deadline" value="${esc(project?.deadline || '')}"></label>
    </div>
    <label class="field"><span>Описание</span><textarea name="description" rows="3" maxlength="500" placeholder="Что должно быть готово">${esc(project?.description || '')}</textarea></label>
  </form>`;

  return openModal({
    title: project ? 'Изменить проект' : 'Новый проект',
    subtitle: 'Проект помогает видеть, куда уходит время',
    content,
    actions: [
      { label: 'Отмена', kind: 'secondary', onClick: ({ close }) => close() },
      {
        label: project ? 'Сохранить' : 'Создать',
        kind: 'primary',
        onClick: async (modal) => {
          const root = modal.root;
          const name = root.querySelector('[name="name"]').value.trim();
          if (!name) throw new Error('Укажите название проекта');
          const payload = {
            name,
            color: root.querySelector('input[name="color"]:checked')?.value || 'teal',
            status: root.querySelector('[name="status"]').value,
            targetMinutes: parseHours(root.querySelector('[name="targetHours"]').value),
            deadline: root.querySelector('[name="deadline"]').value || null,
            description: root.querySelector('[name="description"]').value
          };
          try {
            if (project) await api.projects.update({ id: project.id, patch: payload });
            else await api.projects.add(payload);
            modal.close();
            await onChanged?.();
            showToast(project ? 'Проект обновлён' : 'Проект создан', { kind: 'success' });
          } catch (error) {
            throw new Error(errorMessage(error));
          }
        }
      }
    ]
  });
}

export function openGoalEditor({ goal = null, onChanged } = {}) {
  const content = `<form class="form" data-form="goal" novalidate>
    <label class="field"><span>Цель</span><input type="text" name="title" maxlength="120" value="${esc(goal?.title || '')}" placeholder="Например, 10 часов фокуса" data-autofocus></label>
    <div class="field-row field-row--three">
      <label class="field"><span>Период</span><select name="scope">
        <option value="week" ${goal?.scope !== 'day' ? 'selected' : ''}>Неделя</option>
        <option value="day" ${goal?.scope === 'day' ? 'selected' : ''}>День</option>
      </select></label>
      <label class="field"><span>Цель, часов</span><input type="number" name="targetHours" min="0.1" max="168" step="0.5" value="${hoursValue(goal?.targetMinutes || 600)}"></label>
      <label class="field"><span>Проект</span><select name="projectId">${projectOptions(goal?.projectId || '')}</select></label>
    </div>
    <div class="field-row">
      <label class="field"><span>Категория</span><select name="categoryId"><option value="">Любая</option>${categoryOptions(goal?.categoryId || '')}</select></label>
      <label class="settings-row" style="border-top:0;padding-top:2px">
        <span class="settings-copy"><span class="settings-label">Цель активна</span></span>
        <span class="settings-control"><span class="toggle"><input type="checkbox" name="active" ${goal?.active !== false ? 'checked' : ''}><span class="switch"></span></span></span>
      </label>
    </div>
  </form>`;

  return openModal({
    title: goal ? 'Изменить цель' : 'Новая цель',
    subtitle: 'Сколько времени вы хотите уделить за период',
    content,
    actions: [
      { label: 'Отмена', kind: 'secondary', onClick: ({ close }) => close() },
      {
        label: goal ? 'Сохранить' : 'Создать',
        kind: 'primary',
        onClick: async (modal) => {
          const root = modal.root;
          const title = root.querySelector('[name="title"]').value.trim();
          if (!title) throw new Error('Укажите название цели');
          const payload = {
            title,
            scope: root.querySelector('[name="scope"]').value,
            targetMinutes: parseHours(root.querySelector('[name="targetHours"]').value),
            projectId: root.querySelector('[name="projectId"]').value || null,
            categoryId: root.querySelector('[name="categoryId"]').value || null,
            active: root.querySelector('[name="active"]').checked
          };
          try {
            if (goal) await api.goals.update({ id: goal.id, patch: payload });
            else await api.goals.add(payload);
            modal.close();
            await onChanged?.();
            showToast(goal ? 'Цель обновлена' : 'Цель создана', { kind: 'success' });
          } catch (error) {
            throw new Error(errorMessage(error));
          }
        }
      }
    ]
  });
}

export function openPlanEditor({ plan = null, dateKey = todayKey(), onChanged } = {}) {
  const day = isValidDayKey(dateKey) ? dateKey : todayKey();
  const now = new Date();
  const defaultStart = `${String(Math.min(23, now.getHours() + 1)).padStart(2, '0')}:00`;
  const defaultEnd = `${String(Math.min(23, now.getHours() + 2)).padStart(2, '0')}:00`;
  const start = plan ? formatTime(plan.start) : defaultStart;
  const end = plan ? formatTime(plan.end) : defaultEnd;
  const content = `<form class="form" data-form="plan" novalidate>
    <label class="field"><span>Что планируете</span><input type="text" name="title" maxlength="160" value="${esc(plan?.title || '')}" placeholder="Например, сфокусироваться на отчёте" data-autofocus></label>
    <div class="field-row field-row--three">
      <label class="field"><span>Дата</span><input type="date" name="date" value="${esc(plan ? plan.dayKey : day)}"></label>
      <label class="field"><span>Начало</span><input type="time" name="start" value="${esc(start)}"></label>
      <label class="field"><span>Окончание</span><input type="time" name="end" value="${esc(end)}"></label>
    </div>
    <div class="field-row">
      <label class="field"><span>Проект</span><select name="projectId">${projectOptions(plan?.projectId || '')}</select></label>
      <label class="field"><span>Категория</span><select name="categoryId">${categoryOptions(plan?.categoryId || 'other')}</select></label>
    </div>
    <label class="field"><span>Заметка</span><textarea name="note" rows="2" maxlength="1000" placeholder="Что должно быть готово">${esc(plan?.note || '')}</textarea></label>
    <label class="field"><span>Статус</span><select name="status">
      <option value="planned" ${plan?.status !== 'done' && plan?.status !== 'skipped' ? 'selected' : ''}>Запланировано</option>
      <option value="done" ${plan?.status === 'done' ? 'selected' : ''}>Сделано</option>
      <option value="skipped" ${plan?.status === 'skipped' ? 'selected' : ''}>Пропущено</option>
    </select></label>
  </form>`;

  return openModal({
    title: plan ? 'Изменить блок' : 'Заблокировать время',
    subtitle: 'План поможет сравнить намерение с реальностью',
    content,
    actions: [
      ...(plan ? [{
        label: 'Удалить',
        kind: 'ghost',
        onClick: async (modal) => {
          modal.close();
          await api.plans.remove({ id: plan.id });
          await onChanged?.();
          showToast('Блок удалён', { kind: 'success' });
        }
      }] : []),
      { label: 'Отмена', kind: 'secondary', onClick: ({ close }) => close() },
      {
        label: plan ? 'Сохранить' : 'Запланировать',
        kind: 'primary',
        onClick: async (modal) => {
          const root = modal.root;
          const title = root.querySelector('[name="title"]').value.trim();
          if (!title) throw new Error('Укажите название блока');
          const date = root.querySelector('[name="date"]').value;
          const startValue = root.querySelector('[name="start"]').value;
          const endValue = root.querySelector('[name="end"]').value;
          const startMs = clockToMs(date, startValue);
          let endMs = clockToMs(date, endValue);
          if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) throw new Error('Укажите корректное время');
          if (endMs <= startMs) endMs += 86_400_000;
          if (endMs - startMs > 86_400_000) throw new Error('Блок не может длиться больше суток');
          const payload = {
            title,
            start: startMs,
            end: endMs,
            projectId: root.querySelector('[name="projectId"]').value || null,
            categoryId: root.querySelector('[name="categoryId"]').value,
            note: root.querySelector('[name="note"]').value,
            status: root.querySelector('[name="status"]').value
          };
          try {
            if (plan) await api.plans.update({ id: plan.id, patch: payload });
            else await api.plans.add(payload);
            modal.close();
            await onChanged?.();
            showToast(plan ? 'Блок обновлён' : 'Блок запланирован', { kind: 'success' });
          } catch (error) {
            throw new Error(errorMessage(error));
          }
        }
      }
    ]
  });
}
