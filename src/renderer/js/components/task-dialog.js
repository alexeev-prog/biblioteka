import { api } from '../api.js';
import { state } from '../state.js';
import { formatTime } from '../../../shared/date.js';
import { formatDuration } from '../../../shared/format.js';
import { categoryChoices } from '../dom.js';
import { errorMessage } from './errors.js';
import { openModal } from './modal.js';
import { showToast } from './toast.js';

export function openTaskDialog(options = {}) {
  const manual = state.tracking?.manual;
  if (manual) {
    const elapsed = Math.max(0, Date.now() - manual.startedAt);
    return openModal({
      title: 'Задача идёт',
      subtitle: `Начата в ${formatTime(manual.startedAt)}`,
      size: 'sm',
      content: `<div class="task-active">
        <div class="task-active__title">${manual.title}</div>
        <div class="task-active__time">${formatDuration(elapsed)}</div>
        <p class="settings-note">Пока идёт задача, автоматическая запись по окнам приостановлена. После остановки она продолжится.</p>
      </div>`,
      actions: [
        { label: 'Закрыть', kind: 'secondary', onClick: ({ close }) => close() },
        {
          label: 'Остановить',
          kind: 'primary',
          onClick: async (modal) => {
            modal.setBusy(true);
            try {
              await api.tracking.manualStop();
              modal.close();
              await options.onChanged?.();
              showToast('Задача сохранена', { kind: 'success' });
            } catch (error) {
              throw new Error(errorMessage(error));
            }
          }
        }
      ]
    });
  }

  const categories = state.settings?.categories || [];
  const defaultCategory = state.tracking?.currentCategoryId || 'other';
  const content = `<form class="form" data-form="task" novalidate>
    <label class="field">
      <span>Над чем вы работаете?</span>
      <input type="text" name="title" maxlength="160" placeholder="Например, готовлю отчёт за ноябрь" data-autofocus>
    </label>
    <div class="field">
      <span>Категория</span>
      ${categoryChoices(categories, defaultCategory)}
    </div>
    <p class="settings-note">Пока задача идёт, автоматическая запись по активным окнам приостановится. Остановить задачу можно в нижней панели.</p>
  </form>`;

  return openModal({
    title: 'Начать задачу',
    subtitle: 'Зафиксируйте занятость, когда автоматика не видит контекст',
    content,
    actions: [
      { label: 'Отмена', kind: 'secondary', onClick: ({ close }) => close() },
      {
        label: 'Начать',
        kind: 'primary',
        onClick: async (modal) => {
          const title = modal.root.querySelector('[name="title"]').value.trim();
          if (!title) throw new Error('Укажите, над чем вы работаете');
          const categoryId = modal.root.querySelector('input[name="category"]:checked')?.value || 'other';
          modal.setBusy(true);
          try {
            await api.tracking.manualStart({ title, categoryId });
            modal.close();
            await options.onChanged?.();
            showToast('Задача началась', { kind: 'success' });
          } catch (error) {
            throw new Error(errorMessage(error));
          }
        }
      }
    ]
  });
}
