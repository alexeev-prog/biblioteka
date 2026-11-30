import { api } from '../api.js';
import { state } from '../state.js';
import {
  CATEGORY_COLORS,
  CATEGORY_KINDS,
  COLOR_KEYS,
  makeCategoryId,
  sanitizeName,
  sanitizePatterns
} from '../../../shared/categories.js';
import { esc } from '../dom.js';
import { errorMessage } from './errors.js';
import { openModal } from './modal.js';
import { showToast } from './toast.js';

function palette(selected) {
  return `<div class="palette">${COLOR_KEYS.map((key) => `
    <label class="palette-option" style="--swatch:${CATEGORY_COLORS[key].hex}" title="${CATEGORY_COLORS[key].label}">
      <input type="radio" name="color" value="${key}" ${key === selected ? 'checked' : ''} aria-label="${CATEGORY_COLORS[key].label}">
      <span></span>
    </label>`).join('')}</div>`;
}

export function openCategoryEditor(options = {}) {
  const category = options.category || null;
  const isEdit = Boolean(category);
  const content = `<form class="form" data-form="category" novalidate>
    <label class="field">
      <span>Название</span>
      <input type="text" name="name" maxlength="40" value="${esc(category?.name || '')}" placeholder="Например, Исследование" data-autofocus>
    </label>
    <div class="field">
      <span>Цвет</span>
      ${palette(category?.color || 'teal')}
    </div>
    <label class="field">
      <span>Как учитывать</span>
      <select name="kind">
        ${CATEGORY_KINDS.map((kind) => `<option value="${kind}" ${(category?.kind || 'work') === kind ? 'selected' : ''}>${kind === 'work' ? 'Рабочее время' : kind === 'neutral' ? 'Нейтральное время' : 'Отвлечение'}</option>`).join('')}
      </select>
    </label>
    <p class="field-hint">Категории помогают собирать статистику и понимать, на что уходит время.</p>
  </form>`;

  return openModal({
    title: isEdit ? 'Изменить категорию' : 'Новая категория',
    subtitle: isEdit ? 'Название, цвет и роль в статистике' : 'Категория появится в записях и отчётах',
    content,
    actions: [
      { label: 'Отмена', kind: 'secondary', onClick: ({ close }) => close() },
      {
        label: isEdit ? 'Сохранить' : 'Добавить',
        kind: 'primary',
        onClick: async (modal) => {
          const root = modal.root;
          const name = sanitizeName(root.querySelector('[name="name"]').value, 40);
          if (!name) throw new Error('Укажите название категории');
          const color = root.querySelector('input[name="color"]:checked')?.value || 'teal';
          const kind = root.querySelector('[name="kind"]').value;
          const existing = state.settings?.categories || [];
          if (existing.some((item) => item.id !== category?.id && item.name.toLowerCase() === name.toLowerCase())) {
            throw new Error('Категория с таким названием уже есть');
          }
          if (!isEdit && existing.length >= 24) {
            throw new Error('Достигнут предел в 24 категории');
          }
          let nextCategories;
          if (isEdit) {
            nextCategories = existing.map((item) => (item.id === category.id
              ? { ...item, name, color, kind }
              : item));
          } else {
            nextCategories = [...existing, {
              id: makeCategoryId(name),
              name,
              color,
              kind,
              builtin: false
            }];
          }
          try {
            await api.settings.patch({ categories: nextCategories });
            modal.close();
            await options.onChanged?.();
            showToast(isEdit ? 'Категория обновлена' : 'Категория добавлена', { kind: 'success' });
          } catch (error) {
            throw new Error(errorMessage(error));
          }
        }
      }
    ]
  });
}

export function openRuleEditor(options = {}) {
  const rule = options.rule || null;
  const isEdit = Boolean(rule);
  const categories = state.settings?.categories || [];
  const content = `<form class="form" data-form="rule" novalidate>
    <label class="field">
      <span>Слова в названии окна или приложении</span>
      <input type="text" name="patterns" maxlength="300" value="${esc((rule?.patterns || []).join(', '))}" placeholder="notion, obsidian, research" data-autofocus>
      <span class="field-hint">Через запятую. Совпадение без учёта регистра.</span>
    </label>
    <div class="field-row">
      <label class="field">
        <span>Где искать</span>
        <select name="field">
          <option value="any" ${(rule?.field || 'any') === 'any' ? 'selected' : ''}>Везде</option>
          <option value="title" ${rule?.field === 'title' ? 'selected' : ''}>Только в заголовке</option>
          <option value="app" ${rule?.field === 'app' ? 'selected' : ''}>Только в приложении</option>
        </select>
      </label>
      <label class="field">
        <span>Категория</span>
        <select name="categoryId">
          ${categories.map((category) => `<option value="${esc(category.id)}" ${category.id === (rule?.categoryId || 'other') ? 'selected' : ''}>${esc(category.name)}</option>`).join('')}
        </select>
      </label>
    </div>
    <label class="settings-row" style="border-top:0;padding-top:2px">
      <div class="settings-copy">
        <div class="settings-label">Правило включено</div>
        <div class="settings-desc">Можно временно отключить, не удаляя.</div>
      </div>
      <span class="settings-control">
        <span class="toggle">
          <input type="checkbox" name="enabled" ${rule?.enabled !== false ? 'checked' : ''}>
          <span class="switch"></span>
        </span>
      </span>
    </label>
  </form>`;

  return openModal({
    title: isEdit ? 'Изменить правило' : 'Новое правило',
    subtitle: 'Автоматически относит окна к нужной категории',
    content,
    actions: [
      { label: 'Отмена', kind: 'secondary', onClick: ({ close }) => close() },
      {
        label: isEdit ? 'Сохранить' : 'Добавить',
        kind: 'primary',
        onClick: async (modal) => {
          const root = modal.root;
          const patterns = sanitizePatterns(root.querySelector('[name="patterns"]').value);
          if (!patterns.length) throw new Error('Укажите хотя бы одно слово');
          const field = root.querySelector('[name="field"]').value;
          const categoryId = root.querySelector('[name="categoryId"]').value;
          const enabled = root.querySelector('[name="enabled"]').checked;
          const existing = state.settings?.rules || [];
          const id = rule?.id || `rule-${crypto.randomUUID().slice(0, 8)}`;
          const nextRule = {
            id,
            patterns,
            field,
            categoryId,
            enabled,
            builtin: Boolean(rule?.builtin)
          };
          const nextRules = isEdit
            ? existing.map((item) => (item.id === rule.id ? nextRule : item))
            : [nextRule, ...existing];
          try {
            await api.settings.patch({ rules: nextRules });
            modal.close();
            await options.onChanged?.();
            showToast(isEdit ? 'Правило обновлено' : 'Правило добавлено', { kind: 'success' });
          } catch (error) {
            throw new Error(errorMessage(error));
          }
        }
      }
    ]
  });
}
