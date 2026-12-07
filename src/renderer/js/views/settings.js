import { CATEGORY_KIND_LABELS, getCategory } from '../../../shared/categories.js';
import { todayKey } from '../../../shared/date.js';
import { ACCENTS, ACCENT_KEYS } from '../../../shared/theme.js';
import {
  categoryClass,
  esc,
  pageHead
} from '../dom.js';
import { icon } from '../icons.js';
import { themeIcon } from '../theme.js';

const PROVIDERS = [
  ['auto', 'Автоматически'],
  ['gnome', 'GNOME Shell'],
  ['atspi', 'GNOME (AT-SPI)'],
  ['x11', 'X11 (xprop)'],
  ['sway', 'Sway'],
  ['hyprland', 'Hyprland'],
  ['kdotool', 'KDE Wayland (kdotool)'],
  ['windows', 'Windows (PowerShell)'],
  ['macos', 'macOS (System Events)'],
  ['off', 'Не определять']
];

function providerItems(platform) {
  const linuxOnly = new Set(['gnome', 'atspi', 'x11', 'sway', 'hyprland', 'kdotool']);
  return PROVIDERS.filter(([value]) => {
    if (linuxOnly.has(value)) return platform === 'linux';
    if (value === 'windows') return platform === 'win32';
    if (value === 'macos') return platform === 'darwin';
    return true;
  });
}

function toggleInput(path, checked, options = {}) {
  return `<label class="toggle">
    <input type="checkbox" data-setting="${esc(path)}" ${checked ? 'checked' : ''} ${options.disabled ? 'disabled' : ''}>
    <span class="switch"></span>
  </label>`;
}

function selectInput(path, value, options) {
  return `<select data-setting="${esc(path)}" ${options.disabled ? 'disabled' : ''} aria-label="${esc(options.label || '')}" style="width:auto;min-width:${options.width || 150}px">
    ${options.items.map(([optionValue, label]) => `<option value="${esc(optionValue)}" ${String(value) === String(optionValue) ? 'selected' : ''}>${esc(label)}</option>`).join('')}
  </select>`;
}

function settingRow(label, description, control, extra = '') {
  return `<div class="settings-row">
    <div class="settings-copy">
      <div class="settings-label">${esc(label)}</div>
      ${description ? `<div class="settings-desc">${description}</div>` : ''}
      ${extra}
    </div>
    <div class="settings-control">${control}</div>
  </div>`;
}

function themeButtons(current) {
  return `<div class="segmented" role="tablist" aria-label="Тема оформления">
    ${[['system', 'Системная', 'monitor'], ['light', 'Светлая', 'sun'], ['dark', 'Тёмная', 'moon']].map(([value, label, iconName]) => `
      <button type="button" class="seg-btn ${current === value ? 'is-active' : ''}" data-action="set-theme" data-value="${value}" title="${label}">
        ${icon(iconName, { size: 14 })} ${label}
      </button>`).join('')}
  </div>`;
}

function accentSwatches(current) {
  return `<div class="accent-picker" role="group" aria-label="Акцентный цвет">
    ${ACCENT_KEYS.map((key) => `
      <button type="button" class="accent-swatch ${current === key ? 'is-active' : ''}" data-action="set-accent" data-value="${key}" title="${ACCENTS[key].label}" aria-label="${ACCENTS[key].label}" aria-pressed="${current === key}">
        <span style="--swatch:${ACCENTS[key].hex}"></span>
        <em>${ACCENTS[key].label}</em>
      </button>`).join('')}
  </div>`;
}

function providerStatus(state) {
  const info = state.tracking?.providerInfo || state.provider;
  if (!info) {
    return `<div class="status-box"><span class="status-dot"></span><div class="status-box__text"><strong>Проверяем источник окон…</strong>Статус появится после запуска записи.</div></div>`;
  }
  return `<div class="status-box">
    <span class="status-dot ${info.available ? 'is-ok' : ''}"></span>
    <div class="status-box__text">
      <strong>${esc(info.available ? `${info.label || 'Источник окон'}: доступен` : 'Источник окон недоступен')}</strong>
      ${esc(info.detail || '')}
    </div>
    <button type="button" class="btn btn-secondary btn-sm" data-action="sample-window">Проверить</button>
  </div>`;
}

function extensionBlock(state) {
  if (state.app?.platform !== 'linux') return '';
  const extension = state.integration?.extension;
  if (!extension) return '';
  const active = extension.active;
  const installed = extension.installed;
  const needsRestart = installed && !active;
  return `<div class="settings-row">
    <div class="settings-copy">
      <div class="settings-label">Расширение GNOME</div>
      <div class="settings-desc">${esc(extension.detail)}</div>
      ${needsRestart ? '<div class="settings-note settings-note--warning">После установки GNOME загрузит расширение только после выхода и повторного входа. AT-SPI продолжит работать как запасной вариант.</div>' : ''}
    </div>
    <div class="settings-control">
      <span class="badge ${active ? 'badge--accent' : installed ? 'badge--warning' : ''}">${active ? 'активно' : installed ? 'нужен вход' : 'не установлено'}</span>
      <button type="button" class="btn btn-secondary btn-sm" data-action="install-extension">${active ? 'Обновить' : installed ? 'Переустановить' : 'Установить'}</button>
    </div>
  </div>`;
}

function categoryRows(state) {
  const categories = state.settings?.categories || [];
  return `<div class="category-list">${categories.map((category) => `
    <div class="category-item ${categoryClass(category.color)}">
      <span class="dot"></span>
      <span class="category-item__name">${esc(category.name)}</span>
      <span class="category-item__kind">${esc(CATEGORY_KIND_LABELS[category.kind] || 'Работа')}${category.builtin ? ' · базовая' : ''}</span>
      <div class="category-item__actions">
        <button type="button" class="icon-btn" data-action="edit-category" data-id="${esc(category.id)}" title="Изменить категорию" aria-label="Изменить категорию">${icon('pencil', { size: 14 })}</button>
        ${!category.builtin && category.id !== 'other' ? `<button type="button" class="icon-btn icon-btn--danger" data-action="delete-category" data-id="${esc(category.id)}" title="Удалить категорию" aria-label="Удалить категорию">${icon('trash', { size: 14 })}</button>` : ''}
      </div>
    </div>`).join('')}</div>`;
}

function ruleRow(rule, state) {
  const category = getCategory(state.settings?.categories || [], rule.categoryId) || { name: 'Другое', color: 'slate' };
  const kindLabel = rule.field === 'title' ? 'заголовок'
    : rule.field === 'app' ? 'приложение'
      : rule.field === 'class' ? 'класс окна'
        : 'везде';
  const modeLabel = rule.matchMode === 'regex' ? 'regex' : '';
  return `<div class="rule-row">
    <label class="toggle" title="Правило включено">
      <input type="checkbox" data-rule-toggle="${esc(rule.id)}" ${rule.enabled ? 'checked' : ''}>
      <span class="switch switch--sm"></span>
    </label>
    <span class="rule-row__patterns">${modeLabel ? `<em class="rule-badge">${esc(modeLabel)}</em>` : ''}${esc(rule.patterns.join(', '))}<span class="rule-row__where">· ${kindLabel}</span></span>
    <span class="rule-row__category"><span class="dot ${categoryClass(category.color)}"></span>${esc(category.name)}</span>
    <div class="rule-row__actions">
      <button type="button" class="icon-btn" data-action="edit-rule" data-id="${esc(rule.id)}" title="Изменить правило" aria-label="Изменить правило">${icon('pencil', { size: 14 })}</button>
      ${!rule.builtin ? `<button type="button" class="icon-btn icon-btn--danger" data-action="delete-rule" data-id="${esc(rule.id)}" title="Удалить правило" aria-label="Удалить правило">${icon('trash', { size: 14 })}</button>` : ''}
    </div>
  </div>`;
}

function rulesBlock(state) {
  const rules = state.settings?.rules || [];
  const custom = rules.filter((rule) => !rule.builtin);
  const builtin = rules.filter((rule) => rule.builtin);
  return `<div class="rule-list">
    ${custom.length ? custom.map((rule) => ruleRow(rule, state)).join('') : '<p class="muted small" style="padding:4px 0 8px">Своих правил пока нет. Добавьте слова, регулярные выражения или классы окон.</p>'}
  </div>
  <div class="settings-actions"><button type="button" class="btn btn-secondary btn-sm" data-action="add-rule">${icon('plus', { size: 14 })}Правило</button></div>
  ${builtin.length ? `<details class="rules-defaults">
    <summary>Стандартные правила · ${builtin.length}</summary>
    <div class="rule-list">${builtin.map((rule) => ruleRow(rule, state)).join('')}</div>
  </details>` : ''}`;
}

function integrationSession(state) {
  const session = state.integration?.session;
  if (!session) return '';
  const parts = [];
  if (session.desktop) parts.push(session.desktop.split(':')[0]);
  if (session.sessionType) parts.push(session.sessionType[0].toUpperCase() + session.sessionType.slice(1));
  return parts.join(' · ');
}

function rulesCount(state) {
  return (state.settings?.rules || []).length;
}

export function renderSettings(state) {
  const settings = state.settings;
  if (!settings) return { html: '<div class="settings-view view"><p class="muted">Загружаем настройки…</p></div>' };
  const integration = state.integration || {};
  const extension = integration.extension;
  const provider = state.tracking?.providerInfo || state.provider || {};
  const shortcutRegistered = Boolean(state.shortcutRegistered);
  const actualAutostart = Boolean(integration.autostart?.enabled ?? settings.startup.autostart);
  const desktopInstalled = Boolean(integration.desktopEntry?.installed);
  const dataDir = state.paths?.dataDir || '';
  const sessionLabel = integrationSession(state);
  const categories = settings.categories || [];
  const extensionAvailable = state.app?.platform === 'linux';

  const header = pageHead({
    eyebrow: 'Настройки · данные остаются на компьютере',
    title: 'Настройки',
    subtitle: 'Поведение Biblioteka, запись, интеграция и хранение данных'
  });

  return {
    html: `<div class="settings-view view" data-view="settings">
      ${header}
      ${state.warnings?.length ? `<div class="error-banner">${icon('info', { size: 15 })} ${esc(state.warnings.join(' '))}</div>` : ''}
      <div class="settings-stack">

        <section class="card settings-card">
          <div class="settings-card__head">
            <span class="settings-icon">${icon(themeIcon(settings.theme), { size: 17 })}</span>
            <div><h2>Внешний вид</h2><p>Тема интерфейса и оформление</p></div>
          </div>
          <div class="settings-rows">
            ${settingRow('Тема', 'Системная следует настройке GNOME и меняется автоматически.', themeButtons(settings.theme))}
            ${settingRow('Акцент', 'Цвет кнопок, фокуса и активных элементов.', accentSwatches(settings.ui?.accent || 'green'))}
            ${settingRow('Масштаб интерфейса', 'Крупнее текст и элементы. Быстро: Ctrl + / Ctrl −, сброс — Ctrl 0.', selectInput('ui.zoom', settings.ui.zoom, {
              label: 'Масштаб интерфейса',
              items: [[80, '80%'], [90, '90%'], [100, '100%'], [110, '110%'], [125, '125%'], [150, '150%']],
              width: 100
            }))}
            ${settingRow('Плотность списков', 'Насколько близко расположены записи в ленте и журнале.', selectInput('ui.density', settings.ui.density ?? 'comfortable', {
              label: 'Плотность',
              items: [['cozy', 'Просторно'], ['comfortable', 'Обычно'], ['compact', 'Компактно']],
              width: 120
            }))}
            ${settingRow('Заметки в ленте', 'Показывать знак заметки и текст заметки в записях дня.', toggleInput('ui.showNotes', settings.ui.showNotes ?? true))}
          </div>
        </section>

        <section class="card settings-card">
          <div class="settings-card__head">
            <span class="settings-icon">${icon('activity', { size: 17 })}</span>
            <div><h2>Запись</h2><p>Что и как Biblioteka записывает</p></div>
          </div>
          <div class="settings-rows">
            ${settingRow('Автоматическая запись', 'Собирает ленту дня, когда вы работаете за компьютером.', toggleInput('tracking.enabled', settings.tracking.enabled))}
            ${settingRow('Сохранять заголовки окон', 'Если выключить, останется только приложение и время — без названий страниц и документов.', toggleInput('tracking.captureTitles', settings.tracking.captureTitles))}
            ${settingRow('Источник активного окна', 'Авто выбирает подходящий способ для вашей среды.', selectInput('tracking.provider', settings.tracking.provider, { label: 'Источник окон', items: providerItems(state.app?.platform || 'linux'), width: 190 }))}
            ${settingRow('Интервал опроса', 'Как часто проверять активное окно.', selectInput('tracking.sampleSeconds', settings.tracking.sampleSeconds, {
              label: 'Интервал опроса',
              items: [[10, '10 секунд'], [20, '20 секунд'], [30, '30 секунд'], [60, '1 минута']],
              width: 120
            }))}
            ${settingRow('Пауза при простое', 'Если мышь и клавиатура не использовались дольше этого времени, запись останавливается.', selectInput('tracking.idleMinutes', settings.tracking.idleMinutes, {
              label: 'Порог простоя',
              items: [[3, '3 минуты'], [5, '5 минут'], [10, '10 минут'], [15, '15 минут'], [30, '30 минут']],
              width: 130
            }))}
            ${settingRow('Не записывать эти окна', 'Слова через запятую или с новой строки. Приложения и заголовки с этими словами не попадут в ленту — удобно для менеджеров паролей, банков и личных чатов.', `<textarea data-exclude-list rows="3" spellcheck="false" style="width:260px" placeholder="1password, банк, личное" aria-label="Исключённые окна">${esc((settings.tracking.excludePatterns || []).join('\n'))}</textarea>`)}
          </div>
          ${providerStatus(state)}
          ${extensionAvailable ? extensionBlock(state) : ''}
          <p class="settings-note">${provider.available
            ? 'Активные окна читаются локально. Названия окон никуда не отправляются.'
            : 'Без доступа к заголовкам окон время записывается как «Работа за компьютером». Можно назначить правила вручную.'}</p>
        </section>

        <section class="card settings-card">
          <div class="settings-card__head">
            <span class="settings-icon">${icon('sliders', { size: 17 })}</span>
            <div><h2>Категории</h2><p>Как группировать время в статистике</p></div>
          </div>
          ${categoryRows(state)}
          <div class="settings-actions"><button type="button" class="btn btn-secondary btn-sm" data-action="add-category">${icon('plus', { size: 14 })}Категория</button></div>
          <p class="settings-note">При удалении категории её записи переносятся в «Другое». Цвета помогают читать ленту и отчёты.</p>
        </section>

        <section class="card settings-card">
          <div class="settings-card__head">
            <span class="settings-icon">${icon('filter', { size: 17 })}</span>
            <div><h2>Правила</h2><p>Слова, по которым окна попадают в категории</p></div>
          </div>
          ${rulesBlock(state)}
        </section>

        <section class="card settings-card">
          <div class="settings-card__head">
            <span class="settings-icon">${icon('bell', { size: 17 })}</span>
            <div><h2>Уведомления</h2><p>Напоминания и завершение фокуса</p></div>
          </div>
          <div class="settings-rows">
            ${settingRow('Показывать уведомления', 'Системные уведомления Biblioteka.', toggleInput('notifications.enabled', settings.notifications.enabled))}
            ${settingRow('Напоминать о событиях', 'За выбранное время до начала события из расписания.', toggleInput('notifications.reminders', settings.notifications.reminders, { disabled: !settings.notifications.enabled }))}
            ${settingRow('Сообщать о завершении фокуса', 'Короткое уведомление, когда таймер дошёл до нуля.', toggleInput('notifications.focus', settings.notifications.focus, { disabled: !settings.notifications.enabled }))}
          </div>
          <div class="settings-actions">
            <a class="btn btn-ghost btn-sm" href="#/schedule/${todayKey()}">${icon('calendar', { size: 14 })}Открыть расписание</a>
          </div>
        </section>

        <section class="card settings-card">
          <div class="settings-card__head">
            <span class="settings-icon">${icon('monitor', { size: 17 })}</span>
            <div><h2>Интеграция с системой</h2><p>${esc(sessionLabel || 'Рабочее окружение')}</p></div>
          </div>
          <div class="settings-rows">
            ${settingRow('Запускать при входе', 'Autostart через настройки рабочего стола. Приложение стартует свёрнутым.', `<label class="toggle">
              <input type="checkbox" data-integration="autostart" ${actualAutostart ? 'checked' : ''}>
              <span class="switch"></span>
            </label>`)}
            ${settingRow('Работать в фоне', 'Закрывать окно в трей и продолжать запись. На GNOME нужен трей или глобальное сочетание клавиш.', toggleInput('startup.closeToTray', settings.startup.closeToTray))}
            ${settingRow('Глобальное сочетание', 'Открыть Biblioteka из любого места.', `<div class="settings-control">
              ${toggleInput('startup.shortcutEnabled', settings.startup.shortcutEnabled)}
              <form class="shortcut-form" data-form="shortcut">
                <input type="text" name="shortcut" value="${esc(settings.startup.shortcut)}" aria-label="Глобальное сочетание клавиш" spellcheck="false" data-focus-key="shortcut-input">
                <button type="submit" class="btn btn-secondary btn-sm">Применить</button>
              </form>
            </div>`, `<div class="settings-desc">${shortcutRegistered ? 'Сочетание зарегистрировано.' : 'Сочетание не зарегистрировано или отключено.'}</div>`)}
            ${state.app?.platform === 'linux' ? settingRow('Пункт в меню приложений', desktopInstalled ? 'Ярлык Biblioteka уже добавлен в меню GNOME.' : 'Добавьте приложение в меню, чтобы запускать его из обзора.', `<button type="button" class="btn btn-secondary btn-sm" data-action="add-desktop-entry">${desktopInstalled ? 'Обновить ярлык' : 'Добавить в меню'}</button>`) : ''}
          </div>
          <div class="settings-note">${state.canBackground
            ? 'Фоновая работа доступна: приложение можно закрыть в трей и открыть сочетанием клавиш.'
            : 'На GNOME без индикатора трея закройте окно только после сохранения работы. Сочетание клавиш можно включить выше.'}</div>
        </section>

        <section class="card settings-card">
          <div class="settings-card__head">
            <span class="settings-icon">${icon('refresh', { size: 17 })}</span>
            <div><h2>Обновления</h2><p>Новые версии приходят с GitHub Releases</p></div>
          </div>
          <div class="settings-rows">
            ${settingRow('Автоматически проверять обновления', 'При запуске Biblioteka тихо проверит новую версию на GitHub. Загрузка и установка всегда по вашему решению.', toggleInput('updates.checkOnStart', settings.updates?.checkOnStart ?? true))}
            ${settingRow('Устанавливать без подтверждения', 'После загрузки новая версия установится сама и перезапустит приложение. Не рекомендуется, если вы не готовы к перезапуску в любой момент.', toggleInput('updates.autoInstall', settings.updates?.autoInstall ?? false))}
          </div>
          <div class="settings-actions" style="gap:6px;flex-wrap:wrap">
            <button type="button" class="btn btn-secondary btn-sm" data-action="update-check" ${state.update?.checking ? 'disabled' : ''}>${icon('refresh', { size: 14 })}${state.update?.checking ? 'Проверяем…' : 'Проверить обновления'}</button>
            ${state.update?.available ? `<button type="button" class="btn btn-primary btn-sm" data-action="update-install" ${state.update?.downloading ? 'disabled' : ''}>${state.update?.downloading ? 'Скачиваем…' : `Установить ${esc(state.update.available.version)}`}</button>` : ''}
            ${state.update?.installPending ? `<button type="button" class="btn btn-primary btn-sm" data-action="update-apply">Перезапустить и установить</button>` : ''}
          </div>
          <p class="settings-note" id="update-status">${state.update?.status || 'Проверки выполняются по запросу — приложение само ничего не загружает без вашего согласия.'}</p>
        </section>

        <section class="card settings-card">
          <div class="settings-card__head">
            <span class="settings-icon">${icon('database', { size: 17 })}</span>
            <div><h2>Данные</h2><p>Резервные копии и локальное хранилище</p></div>
          </div>
          <div class="settings-rows">
            ${settingRow('Автоматические копии', 'Полная резервная копия со всеми записями, проектами и расписанием сохраняется в папку данных по расписанию.', toggleInput('backups.enabled', settings.backups?.enabled ?? false))}
            ${settingRow('Частота', 'Как часто создавать автоматическую копию.', selectInput('backups.interval', settings.backups?.interval ?? 'daily', {
              label: 'Частота копий',
              items: [['daily', 'Каждый день'], ['weekly', 'Каждую неделю'], ['monthly', 'Каждый месяц']],
              width: 140
            }))}
            ${settingRow('Хранить копий', 'Сколько последних автоматических копий оставлять. Старые удаляются, чтобы папка не росла бесконечно.', selectInput('backups.retention', settings.backups?.retention ?? 7, {
              label: 'Сколько хранить',
              items: [[3, '3'], [5, '5'], [7, '7'], [14, '14'], [30, '30']],
              width: 90
            }))}
            ${settingRow('Тема отчётов', 'Цвет HTML и PDF отчётов при выгрузке.', selectInput('export.theme', settings.export?.theme ?? 'light', {
              label: 'Тема отчётов',
              items: [['light', 'Светлая'], ['dark', 'Тёмная']],
              width: 110
            }))}
            <div class="settings-row">
              <div class="settings-copy">
                <div class="settings-label">Папка данных</div>
                <div class="settings-desc">Записи, настройки, расписание и автоматические копии хранятся здесь.</div>
                <div class="path-field"><span>${esc(dataDir)}</span></div>
              </div>
              <div class="settings-control"><button type="button" class="btn btn-secondary btn-sm" data-action="open-data-folder">Открыть</button></div>
            </div>
          </div>
          <div class="settings-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-action="backup-export">${icon('download', { size: 14 })}Сохранить копию</button>
            <button type="button" class="btn btn-secondary btn-sm" data-action="backup-import">${icon('upload', { size: 14 })}Импортировать</button>
            <button type="button" class="btn btn-ghost btn-sm" data-action="backup-now-automatic">${icon('database', { size: 14 })}Создать авто-копию</button>
          </div>
          <div class="danger-zone">
            <button type="button" class="btn btn-ghost btn-sm danger-text" data-action="clear-entries">${icon('trash', { size: 14 })}Удалить все записи</button>
            <p class="settings-desc" style="margin-top:6px">Расписание, настройки и категории останутся. Действие необратимо.</p>
          </div>
        </section>

        <section class="card settings-card">
          <div class="settings-card__head">
            <span class="settings-icon">${icon('info', { size: 17 })}</span>
            <div><h2>О приложении</h2><p>Biblioteka — память вашего дня</p></div>
          </div>
          <div class="about-grid">
            <div class="about-row"><span>Версия</span><strong>${esc(state.app?.version || '1.0.0')}</strong></div>
            <div class="about-row"><span>Платформа</span><strong>${esc(state.app?.platform || 'linux')}</strong></div>
            <div class="about-row"><span>Данные</span><strong>только на этом компьютере</strong></div>
            <div class="about-row"><span>Правил</span><strong>${rulesCount(state)}</strong></div>
          </div>
          <p class="settings-note">Biblioteka не создаёт аккаунт, не отправляет телеметрию и не подключается к облаку. Все записи, статистика и расписание лежат в локальной папке, которую можно скопировать или удалить.</p>
          <div class="shortcuts-list">
            <div class="shortcut-line"><span>Быстрые действия</span><span class="shortcut-keys"><span class="kbd">Ctrl</span><span class="kbd">K</span></span></div>
            <div class="shortcut-line"><span>Инсайты</span><span class="shortcut-keys"><span class="kbd">Ctrl</span><span class="kbd">6</span></span></div>
            <div class="shortcut-line"><span>Новая запись</span><span class="shortcut-keys"><span class="kbd">Ctrl</span><span class="kbd">N</span></span></div>
            <div class="shortcut-line"><span>Настройки</span><span class="shortcut-keys"><span class="kbd">Ctrl</span><span class="kbd">,</span></span></div>
            <div class="shortcut-line"><span>Сегодня</span><span class="shortcut-keys"><span class="kbd">T</span></span></div>
            <div class="shortcut-line"><span>Следующий / прошлый день</span><span class="shortcut-keys"><span class="kbd">←</span><span class="kbd">→</span></span></div>
            <div class="shortcut-line"><span>День / неделя / статистика</span><span class="shortcut-keys"><span class="kbd">Ctrl</span><span class="kbd">1</span><span class="kbd">2</span><span class="kbd">3</span></span></div>
            <div class="shortcut-line"><span>Режим фокуса</span><span class="shortcut-keys"><span class="kbd">Ctrl</span><span class="kbd">Shift</span><span class="kbd">F</span></span></div>
          </div>
          <div class="settings-actions" style="margin-top:16px">
            <button type="button" class="btn btn-secondary btn-sm" data-action="restart-onboarding">${icon('sparkles', { size: 14 })}Пройти знакомство заново</button>
            <button type="button" class="btn btn-ghost btn-sm" data-action="quit-app">Выйти из Biblioteka</button>
          </div>
        </section>

      </div>
    </div>`
  };
}
