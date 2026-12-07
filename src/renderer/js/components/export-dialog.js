import { api } from '../api.js';
import {
  endOfWeek,
  formatDateRange,
  isValidDayKey,
  monthEnd,
  monthStart,
  startOfWeek,
  todayKey
} from '../../../shared/date.js';
import { icon } from '../icons.js';
import { esc } from '../dom.js';
import { errorMessage } from './errors.js';
import { openModal } from './modal.js';
import { showToast } from './toast.js';

const FORMATS = [
  { id: 'report-md', title: 'Markdown', desc: 'Отчёт с итогами и записями', icon: 'book' },
  { id: 'csv', title: 'CSV-таблица', desc: 'Для Excel и таблиц', icon: 'file-text' },
  { id: 'report-html', title: 'HTML-отчёт', desc: 'Для печати и отправки', icon: 'monitor' },
  { id: 'report-pdf', title: 'PDF', desc: 'Готовый документ', icon: 'download' },
  { id: 'ics', title: 'Календарь .ics', desc: 'События для календаря', icon: 'calendar' },
  { id: 'backup', title: 'Резервная копия', desc: 'Все данные и настройки', icon: 'database' }
];

function detectScope(fromKey, toKey) {
  if (!fromKey || !toKey || fromKey === toKey) return 'day';
  if (fromKey === startOfWeek(fromKey) && toKey === endOfWeek(fromKey)) return 'week';
  if (fromKey === monthStart(fromKey) && toKey === monthEnd(fromKey)) return 'month';
  return 'custom';
}

export function openExportDialog(options = {}) {
  const context = options.context || 'entries';
  const defaultFormat = options.format || (context === 'schedule' ? 'ics' : 'report-md');
  const anchorKey = isValidDayKey(options.anchorKey) ? options.anchorKey : todayKey();
  const initialFrom = isValidDayKey(options.fromKey) ? options.fromKey : anchorKey;
  const initialTo = isValidDayKey(options.toKey) ? options.toKey : anchorKey;
  const initialScope = options.scope || detectScope(initialFrom, initialTo);
  const projects = options.projects || [];
  const initialProjectId = options.projectId || 'all';
  const initialTheme = options.theme || 'light';
  let scope = initialScope;
  let selectedFormat = defaultFormat;
  let projectId = initialProjectId;
  let reportTheme = initialTheme;

  const content = `<div class="form">
    <div class="field">
      <span>Формат</span>
      <div class="export-formats">
        ${FORMATS.map((format) => `<label class="format-card ${format.id === defaultFormat ? 'is-selected' : ''}" data-format-card="${format.id}">
          <input type="radio" name="exportFormat" value="${format.id}" ${format.id === defaultFormat ? 'checked' : ''}>
          <span class="format-card__icon">${icon(format.icon, { size: 16 })}</span>
          <span class="format-card__body"><strong>${format.title}</strong><span>${format.desc}</span></span>
        </label>`).join('')}
      </div>
    </div>
    <div class="export-theme" data-export-theme>
      <div class="field">
        <span>Тема отчёта</span>
        <div class="segmented" data-export-theme-group>
          <button type="button" class="seg-btn ${reportTheme === 'light' ? 'is-active' : ''}" data-export-theme-value="light">Светлая</button>
          <button type="button" class="seg-btn ${reportTheme === 'dark' ? 'is-active' : ''}" data-export-theme-value="dark">Тёмная</button>
        </div>
      </div>
    </div>
    ${projects.length ? `<div class="field">
      <span>Проект</span>
      <select name="exportProject" data-export-project>
        <option value="all">Все проекты</option>
        ${projects.map((project) => `<option value="${esc(project.id)}" ${project.id === projectId ? 'selected' : ''}>${esc(project.name)}</option>`).join('')}
      </select>
    </div>` : ''}
    <div class="export-period" data-export-period>
      <div class="field">
        <span>Период</span>
        <div class="segmented" data-export-scopes>
          <button type="button" class="seg-btn ${scope === 'day' ? 'is-active' : ''}" data-export-scope="day">День</button>
          <button type="button" class="seg-btn ${scope === 'week' ? 'is-active' : ''}" data-export-scope="week">Неделя</button>
          <button type="button" class="seg-btn ${scope === 'month' ? 'is-active' : ''}" data-export-scope="month">Месяц</button>
          <button type="button" class="seg-btn ${scope === 'custom' ? 'is-active' : ''}" data-export-scope="custom">Период</button>
        </div>
      </div>
      <div class="period-row">
        <label class="field"><span>С</span><input type="date" name="exportFrom" value="${esc(initialFrom)}"></label>
        <label class="field"><span>По</span><input type="date" name="exportTo" value="${esc(initialTo)}"></label>
      </div>
    </div>
    <p class="export-note" data-export-backup hidden>Резервная копия содержит все записи, расписание и настройки. Период и проект не используются.</p>
    <p class="export-note">Файл формируется локально и сохраняется туда, куда вы укажете. Данные не отправляются в интернет.</p>
  </div>`;

  return openModal({
    title: context === 'schedule' ? 'Выгрузить расписание' : 'Выгрузить данные',
    subtitle: 'Записи, отчёты и резервные копии',
    content,
    size: 'md',
    actions: [
      { label: 'Отмена', kind: 'secondary', onClick: ({ close }) => close() },
      {
        label: 'Выгрузить',
        kind: 'primary',
        onClick: async (modal) => {
          const root = modal.root;
          const format = root.querySelector('input[name="exportFormat"]:checked')?.value || 'report-md';
          const fromInput = root.querySelector('[name="exportFrom"]');
          const toInput = root.querySelector('[name="exportTo"]');
          const projectSelect = root.querySelector('[name="exportProject"]');
          projectId = projectSelect?.value || 'all';
          const projectFilter = projectId === 'all' ? '' : projectId;
          let fromKey = fromInput.value;
          let toKey = toInput.value;
          if (format !== 'backup') {
            if (!isValidDayKey(fromKey) || !isValidDayKey(toKey)) throw new Error('Проверьте даты периода');
            if (fromKey > toKey) throw new Error('Начало периода позже окончания');
          } else {
            fromKey = todayKey();
            toKey = todayKey();
          }
          const label = format === 'backup'
            ? 'Резервная копия'
            : `${scope === 'week' ? 'Неделя' : scope === 'month' ? 'Месяц' : scope === 'day' ? 'День' : 'Период'} · ${formatDateRange(fromKey, toKey)}`;
          try {
            const result = await api.export.run({ format, fromKey, toKey, scopeLabel: label, projectId: projectFilter, theme: reportTheme });
            if (result?.canceled) return;
            modal.close();
            api.settings.patch({ export: { format, theme: reportTheme } }).catch(() => {});
            showToast(`Файл сохранён: ${result.label || 'выгрузка'}`, {
              kind: 'success',
              action: result.path ? {
                label: 'Показать',
                onClick: () => api.system.reveal(result.path)
              } : null
            });
            await options.onDone?.();
          } catch (error) {
            throw new Error(errorMessage(error));
          }
        }
      }
    ],
    onMount: (modal) => {
      const root = modal.root;
      const periodBlock = root.querySelector('[data-export-period]');
      const backupNote = root.querySelector('[data-export-backup]');
      const themeBlock = root.querySelector('[data-export-theme]');
      const fromInput = root.querySelector('[name="exportFrom"]');
      const toInput = root.querySelector('[name="exportTo"]');

      const updateFormat = () => {
        selectedFormat = root.querySelector('input[name="exportFormat"]:checked')?.value || 'report-md';
        root.querySelectorAll('[data-format-card]').forEach((card) => {
          card.classList.toggle('is-selected', card.dataset.formatCard === selectedFormat);
        });
        const isBackup = selectedFormat === 'backup';
        const isHtml = selectedFormat === 'report-html' || selectedFormat === 'report-pdf';
        periodBlock.hidden = isBackup;
        backupNote.hidden = !isBackup;
        if (themeBlock) themeBlock.hidden = !isHtml || isBackup;
      };

      const setScope = (value) => {
        scope = value;
        root.querySelectorAll('[data-export-scope]').forEach((button) => {
          button.classList.toggle('is-active', button.dataset.exportScope === value);
        });
        if (value === 'custom') return;
        if (value === 'day') {
          fromInput.value = anchorKey;
          toInput.value = anchorKey;
        } else if (value === 'week') {
          fromInput.value = startOfWeek(anchorKey);
          toInput.value = endOfWeek(anchorKey);
        } else if (value === 'month') {
          fromInput.value = monthStart(anchorKey);
          toInput.value = monthEnd(anchorKey);
        }
      };

      root.querySelectorAll('input[name="exportFormat"]').forEach((input) => {
        input.addEventListener('change', updateFormat);
      });
      root.querySelectorAll('[data-export-scope]').forEach((button) => {
        button.addEventListener('click', () => setScope(button.dataset.exportScope));
      });
      root.querySelectorAll('[data-export-theme-value]').forEach((button) => {
        button.addEventListener('click', () => {
          reportTheme = button.dataset.exportThemeValue;
          root.querySelectorAll('[data-export-theme-value]').forEach((item) => {
            item.classList.toggle('is-active', item === button);
          });
        });
      });
      [fromInput, toInput].forEach((input) => {
        input.addEventListener('change', () => setScope('custom'));
      });
      updateFormat();
    }
  });
}
