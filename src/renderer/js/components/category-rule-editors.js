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
import { icon } from '../icons.js';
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
  const matchMode = rule?.matchMode === 'regex' ? 'regex' : 'substring';
  const testSample = rule?.testSample || '';
  const sampleStatus = rule?.sampleStatus || null;
  const patternsValue = (rule?.patterns || []).join(', ');
  const hint = matchMode === 'regex'
    ? 'Регулярные выражения — через запятую. Например: ^git|\\[BIL\\].*|отчёт за \\d{2}\\.\\d{2}'
    : 'Через запятую. Совпадение без учёта регистра. Слова, похожие на регулярные выражения (^, \\d, [a-z]), распознаются как regex автоматически.';
  const content = `<form class="form" data-form="rule" novalidate>
    <label class="field">
      <span>Шаблоны</span>
      <input type="text" name="patterns" maxlength="600" value="${esc(patternsValue)}" data-rule-patterns placeholder="notion, obsidian, ^git|complete:/record" data-autofocus>
      <span class="field-hint">${hint}</span>
    </label>
    <div class="field">
      <span>Способ сравнения</span>
      <div class="segmented" role="group" aria-label="Способ сравнения">
        <button type="button" class="seg-btn ${matchMode === 'substring' ? 'is-active' : ''}" data-rule-mode="substring">Слово/часть текста</button>
        <button type="button" class="seg-btn ${matchMode === 'regex' ? 'is-active' : ''}" data-rule-mode="regex">Регулярные выражения</button>
      </div>
      <span class="field-hint">Regex применяются по регистронезависимому совпадению; слово — просто вхождение.</span>
    </div>
    <div class="field-row">
      <label class="field">
        <span>Где искать</span>
        <select name="field">
          <option value="any" ${(rule?.field || 'any') === 'any' ? 'selected' : ''}>Везде</option>
          <option value="title" ${rule?.field === 'title' ? 'selected' : ''}>Только в заголовке</option>
          <option value="app" ${rule?.field === 'app' ? 'selected' : ''}>Только в приложении</option>
          <option value="class" ${rule?.field === 'class' ? 'selected' : ''}>Только в классе окна</option>
        </select>
        <span class="field-hint">Класс окна — техническое имя (например code, firefox, org.gnome.Nautilus).</span>
      </label>
      <label class="field">
        <span>Категория</span>
        <select name="categoryId">
          ${categories.map((category) => `<option value="${esc(category.id)}" ${category.id === (rule?.categoryId || 'other') ? 'selected' : ''}>${esc(category.name)}</option>`).join('')}
        </select>
      </label>
    </div>
    <div class="sample-tester">
      <div class="sample-tester__head">
        <span>Проверить правило на окне</span>
        <button type="button" class="btn btn-ghost btn-sm" data-action="sample-test-copy" title="Скопировать текущее активное окно">${icon('eye', { size: 13 })}Взять активное окно</button>
      </div>
      <div class="sample-tester__fields">
        <label class="field">
          <span>Приложение</span>
          <input type="text" name="testApp" value="${esc(rule?.testApp || '')}" placeholder="code, firefox, org.gnome.Nautilus">
        </label>
        <label class="field">
          <span>Класс окна</span>
          <input type="text" name="testClass" value="${esc(rule?.testClass || '')}" placeholder="code, Firefox, gnome-text-editor">
        </label>
        <label class="field">
          <span>Заголовок</span>
          <input type="text" name="testTitle" value="${esc(rule?.testTitle || '')}" placeholder="main.js — Visual Studio Code">
        </label>
      </div>
      <div class="sample-tester__result" data-sample-result>${sampleStatus || '<span class="muted small">Заполните поля и нажмите «Проверить».</span>'}</div>
      <button type="button" class="btn btn-secondary btn-sm" data-action="sample-test-run">${icon('check', { size: 13 })}Проверить</button>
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
    size: 'lg',
    actions: [
      { label: 'Отмена', kind: 'secondary', onClick: ({ close }) => close() },
      {
        label: isEdit ? 'Сохранить' : 'Добавить',
        kind: 'primary',
        onClick: async (modal) => {
          const root = modal.root;
          const patterns = sanitizePatterns(root.querySelector('[name="patterns"]').value);
          if (!patterns.length) throw new Error('Укажите хотя бы один шаблон');
          const matchModeValue = root.querySelector('.seg-btn.is-active[data-rule-mode]')?.dataset.ruleMode === 'regex'
            ? 'regex'
            : 'substring';
          if (matchModeValue === 'regex') {
            for (const pattern of patterns) {
              try {
                // eslint-disable-next-line no-new
                new RegExp(pattern, 'i');
              } catch {
                throw new Error(`Некорректное регулярное выражение: ${pattern}`);
              }
            }
          }
          const field = root.querySelector('[name="field"]').value;
          const categoryId = root.querySelector('[name="categoryId"]').value;
          const enabled = root.querySelector('[name="enabled"]').checked;
          const existing = state.settings?.rules || [];
          const id = rule?.id || `rule-${crypto.randomUUID().slice(0, 8)}`;
          const nextRule = {
            id,
            patterns,
            matchMode: matchModeValue,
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
    ],
    onMount: (modal) => {
      const root = modal.root;
      const modeButtons = root.querySelectorAll('[data-rule-mode]');
      const patternsInput = root.querySelector('[data-rule-patterns]');
      const hintSpan = root.querySelector('.field-hint');

      const updateMode = (mode) => {
        modeButtons.forEach((button) => {
          button.classList.toggle('is-active', button.dataset.ruleMode === mode);
        });
        if (hintSpan) {
          hintSpan.textContent = mode === 'regex'
            ? 'Регулярные выражения — через запятую. Например: ^git|\\[BIL\\].*|отчёт за \\d{2}\\.\\d{2}'
            : 'Через запятую. Совпадение без учёта регистра. Слова, похожие на регулярные выражения (^, \\d, [a-z]), распознаются как regex автоматически.';
        }
      };

      modeButtons.forEach((button) => {
        button.addEventListener('click', () => updateMode(button.dataset.ruleMode));
      });

      const runTest = async () => {
        const patterns = sanitizePatterns(patternsInput.value);
        const title = root.querySelector('[name="testTitle"]').value || '';
        const app = root.querySelector('[name="testApp"]').value || '';
        const className = root.querySelector('[name="testClass"]').value || '';
        const field = root.querySelector('[name="field"]').value;
        const mode = root.querySelector('.seg-btn.is-active[data-rule-mode]')?.dataset.ruleMode === 'regex' ? 'regex' : 'substring';
        const resultBox = root.querySelector('[data-sample-result]');
        try {
          const result = await api.tracking.testWindow({ patterns, matchMode: mode, field, title, app, className });
          const matched = result?.matched;
          const ruleLabel = result?.category ? `«${result.category.name}»` : '«Другое»';
          resultBox.innerHTML = `<span class="badge ${matched ? 'badge--accent' : ''}">${matched ? 'Совпадает' : 'Не совпадает'}</span>${matched ? ` <span class="muted small">→ ${esc(ruleLabel)}</span>` : ''}`;
          modal.root.querySelector('[data-action="sample-test-copy"]')?.setAttribute('data-sample-used', '1');
        } catch (error) {
          resultBox.innerHTML = `<span class="badge badge--warning">${esc(errorMessage(error))}</span>`;
        }
      };

      root.querySelector('[data-action="sample-test-run"]')?.addEventListener('click', runTest);
      root.querySelector('[data-action="sample-test-copy"]')?.addEventListener('click', async () => {
        try {
          const sample = await api.tracking.currentWindow();
          if (!sample) {
            showToast('Активное окно недоступно', { kind: 'warning' });
            return;
          }
          const appInput = root.querySelector('[name="testApp"]');
          const classInput = root.querySelector('[name="testClass"]');
          const titleInput = root.querySelector('[name="testTitle"]');
          if (sample.app) appInput.value = sample.app;
          if (sample.className) classInput.value = sample.className;
          if (sample.title) titleInput.value = sample.title;
          showToast('Окно подставлено. Нажмите «Проверить».', { kind: 'success', duration: 3000 });
        } catch (error) {
          showToast(errorMessage(error), { kind: 'error' });
        }
      });
    }
  });
}
