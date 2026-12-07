import { api } from './api.js';
import { state, setProjects, setSchedule, setTracking } from './state.js';
import { applyAccent, applyTheme, themeIcon, themeLabel } from './theme.js';
import { ensureRoute, navigate, parseRoute, routeSignature } from './router.js';
import { ONBOARDING_SLIDES, renderOnboarding } from './components/onboarding.js';
import { renderDay } from './views/day.js';
import { renderWeek } from './views/week.js';
import { renderStats } from './views/stats.js';
import { renderInsights } from './views/insights.js';
import { renderPlan } from './views/plan.js';
import { renderSchedule } from './views/schedule.js';
import { renderJournal } from './views/journal.js';
import { renderSettings } from './views/settings.js';
import { renderFocus } from './views/focus.js';
import { openEntryEditor } from './components/entry-editor.js';
import { openTaskDialog } from './components/task-dialog.js';
import { openScheduleEditor } from './components/schedule-editor.js';
import { openCategoryEditor, openRuleEditor } from './components/category-rule-editors.js';
import { openExportDialog } from './components/export-dialog.js';
import { openCommandPalette } from './components/command-palette.js';
import { openGoalEditor, openPlanEditor, openProjectEditor } from './components/planning-editors.js';
import { confirmDialog, isModalOpen } from './components/modal.js';
import { showToast } from './components/toast.js';
import { errorMessage } from './components/errors.js';
import { icon } from './icons.js';
import { esc } from './dom.js';
import {
  addDays,
  addMonths,
  isValidDayKey,
  minutesOfDay,
  todayKey
} from '../../shared/date.js';
import { formatDuration, formatTimer } from '../../shared/format.js';
import { buildLoadSpec, journalRange, statsRange } from './ranges.js';

const appRoot = document.getElementById('app');
const VIEWS = {
  day: renderDay,
  week: renderWeek,
  stats: renderStats,
  insights: renderInsights,
  plan: renderPlan,
  schedule: renderSchedule,
  journal: renderJournal,
  settings: renderSettings,
  focus: renderFocus
};
const timelineScrolls = new Map();
const earlyEvents = [];
let shellBuilt = false;
let lastSignature = '';
let previousLoadedKey = null;
let dataReloadTimer = null;
let liveTickTimer = null;
let onboardingBusy = false;

function hideSplash() {
  const splash = document.getElementById('splash');
  if (!splash) return;
  splash.classList.add('is-hidden');
  setTimeout(() => splash.remove(), 420);
}

function renderFatal(error) {
  hideSplash();
  console.error(error);
  api.app.logError(String(error?.stack || error?.message || error)).catch(() => {});
  if (!appRoot) return;
  appRoot.innerHTML = `<div class="fatal-error card">
    <h1>Biblioteka не смогла открыться</h1>
    <p>Данные на диске не изменялись. Попробуйте перезагрузить окно; если ошибка повторяется, пришлите лог.</p>
    <pre></pre>
    <button type="button" class="btn btn-primary" data-reload>Перезагрузить</button>
  </div>`;
  const pre = appRoot.querySelector('pre');
  if (pre) pre.textContent = String(error?.stack || error?.message || error);
  appRoot.querySelector('[data-reload]')?.addEventListener('click', () => window.location.reload());
}

function applyBoot(boot) {
  state.settings = boot.settings;
  state.theme = boot.resolvedTheme;
  state.themeSource = boot.settings.theme;
  state.tracking = boot.tracking;
  state.focus = boot.focus || { active: false, lastCompleted: null };
  state.provider = boot.provider || boot.tracking?.providerInfo || null;
  setProjects(boot.projects || []);
  state.integration = boot.integration;
  state.app = boot.app;
  state.paths = boot.paths;
  state.warnings = boot.warnings || [];
  state.shortcutRegistered = Boolean(boot.shortcutRegistered);
  state.canBackground = Boolean(boot.canBackground);
  state.revision = boot.revision || 0;
  state.ui.onboarding = !boot.settings.onboarding.done;
  if (state.ui.onboarding) state.ui.onboardingEnabled = true;
  state.booted = true;
  applyTheme(boot.resolvedTheme);
}

function renderOnboardingView() {
  shellBuilt = false;
  appRoot.innerHTML = renderOnboarding(state);
}

function buildShell() {
  const today = todayKey();
  const dateForNav = ['day', 'week', 'schedule'].includes(state.route.name)
    ? state.route.dateKey
    : today;
  const navItems = [
    { name: 'day', label: 'День', iconName: 'clock', href: `#/day/${dateForNav}` },
    { name: 'week', label: 'Неделя', iconName: 'calendar-days', href: `#/week/${dateForNav}` },
    { name: 'stats', label: 'Статистика', iconName: 'chart', href: '#/stats' },
    { name: 'insights', label: 'Инсайты', iconName: 'flame', href: '#/insights' },
    { name: 'plan', label: 'План', iconName: 'target', href: '#/plan' },
    { name: 'schedule', label: 'Расписание', iconName: 'calendar', href: `#/schedule/${dateForNav}` },
    { name: 'journal', label: 'Журнал', iconName: 'list', href: '#/journal' }
  ];
  appRoot.innerHTML = `<div class="app-shell">
    <aside class="rail">
      <a class="brand" href="#/day/${today}" aria-label="Biblioteka — день">
        <svg viewBox="0 0 32 32" width="40" height="40" aria-hidden="true">
          <rect width="32" height="32" rx="9" fill="#15181b"></rect>
          <path d="M10 7h12v18l-6-4.4L10 25Z" fill="#8de24d"></path>
        </svg>
      </a>
      <nav class="rail-nav" aria-label="Основная навигация">
        ${navItems.map((item) => `<a class="rail-btn ${state.route.name === item.name ? 'is-active' : ''}" data-nav="${item.name}" href="${item.href}" data-tip="${item.label}" aria-label="${item.label}">
          ${icon(item.iconName, { size: 19 })}
        </a>`).join('')}
      </nav>
      <div class="rail-bottom">
        <button type="button" class="rail-btn" data-action="theme-toggle" data-theme-button data-tip="${themeLabel(state.settings?.theme)}" aria-label="${themeLabel(state.settings?.theme)}">
          ${icon(themeIcon(state.settings?.theme), { size: 19 })}
        </button>
        <a class="rail-btn ${state.route.name === 'settings' ? 'is-active' : ''}" data-nav="settings" href="#/settings" data-tip="Настройки" aria-label="Настройки">
          ${icon('sliders', { size: 19 })}
        </a>
      </div>
    </aside>
    <main class="workspace">
      <div class="main-scroll" id="main-scroll">
        <div class="view-root" id="view-root"></div>
      </div>
      <div id="dock-root"></div>
    </main>
  </div>`;
  shellBuilt = true;
}

function updateShell() {
  if (!shellBuilt) return;
  document.querySelectorAll('[data-nav]').forEach((element) => {
    const active = element.dataset.nav === state.route.name;
    element.classList.toggle('is-active', active);
    if (active) element.setAttribute('aria-current', 'page');
    else element.removeAttribute('aria-current');
  });
  const themeButton = document.querySelector('[data-theme-button]');
  if (themeButton) {
    const source = state.settings?.theme || 'system';
    themeButton.innerHTML = icon(themeIcon(source), { size: 19 });
    themeButton.dataset.tip = themeLabel(source);
    themeButton.setAttribute('aria-label', themeLabel(source));
  }
}

function render() {
  if (!state.booted) return;
  if (state.ui.onboarding) {
    renderOnboardingView();
    return;
  }
  if (state.route.name === 'focus') {
    appRoot.innerHTML = renderFocus(state).html;
    shellBuilt = false;
    return;
  }
  if (!shellBuilt || !document.getElementById('view-root')) buildShell();
  updateShell();
  renderView();
  renderDock();
}

function renderView() {
  const viewRoot = document.getElementById('view-root');
  if (!viewRoot) return;
  const mainScroll = document.getElementById('main-scroll');
  const renderer = VIEWS[state.route.name];
  if (!renderer) return;
  const currentSignature = routeSignature(state.route);
  const previousSignature = lastSignature;
  const focused = document.activeElement;
  let focusInfo = null;
  if (focused && viewRoot.contains(focused)) {
    const key = focused.getAttribute('data-focus-key') || focused.getAttribute('name') || focused.id;
    if (key) {
      focusInfo = {
        key,
        start: typeof focused.selectionStart === 'number' ? focused.selectionStart : null,
        end: typeof focused.selectionEnd === 'number' ? focused.selectionEnd : null
      };
    }
  }
  const previousMainScroll = mainScroll ? mainScroll.scrollTop : 0;
  const previousTimelineElement = viewRoot.querySelector('.timeline__scroll');
  const previousTimelineScroll = previousTimelineElement ? previousTimelineElement.scrollTop : null;
  if (previousTimelineScroll !== null && previousSignature) {
    timelineScrolls.set(previousSignature, previousTimelineScroll);
  }

  let result;
  try {
    result = renderer(state) || { html: '' };
  } catch (error) {
    console.error(error);
    api.app.logError(`render ${state.route.name}: ${error?.stack || error?.message || error}`).catch(() => {});
    result = {
      html: `<div class="view"><div class="error-banner">${icon('alert', { size: 15 })} Не удалось отрисовать экран. ${esc(error.message || '')}</div></div>`
    };
  }
  viewRoot.innerHTML = result.html;

  const routeChanged = previousSignature !== currentSignature;
  if (mainScroll) {
    mainScroll.scrollTop = routeChanged ? 0 : previousMainScroll;
  }
  const timeline = viewRoot.querySelector('.timeline__scroll');
  if (timeline && !routeChanged) {
    const saved = timelineScrolls.get(currentSignature);
    if (saved !== null && saved !== undefined) timeline.scrollTop = saved;
  }
  result.afterRender?.(viewRoot);
  lastSignature = currentSignature;
  if (timeline) {
    timelineScrolls.set(currentSignature, timeline.scrollTop);
  }
  previousLoadedKey = state.data.loadedKey;

  if (focusInfo) {
    const selector = `[data-focus-key="${CSS.escape(focusInfo.key)}"], [name="${CSS.escape(focusInfo.key)}"], #${CSS.escape(focusInfo.key)}`;
    const target = viewRoot.querySelector(selector);
    if (target) {
      target.focus({ preventScroll: true });
      if (focusInfo.start !== null && typeof target.setSelectionRange === 'function') {
        try {
          target.setSelectionRange(focusInfo.start, focusInfo.end);
        } catch {
          // Some inputs do not support selection ranges.
        }
      }
    }
  }
}

function dockStatus() {
  const tracking = state.tracking || {};
  const manual = tracking.manual;
  const enabled = Boolean(state.settings?.tracking?.enabled);
  if (manual) {
    return {
      action: 'manual-open',
      label: manual.title,
      time: formatTimer(Math.max(0, Date.now() - manual.startedAt)),
      dot: 'is-live',
      title: 'Открыть активную задачу'
    };
  }
  if (!enabled) {
    return { action: 'toggle-tracking', label: 'Запись на паузе', time: '', dot: '', title: 'Включить автоматическую запись' };
  }
  if (tracking.mode === 'idle') {
    return { action: 'toggle-tracking', label: 'Нет активности', time: '', dot: 'is-idle', title: 'Запись включена, но ввода нет. Нажмите, чтобы поставить на паузу.' };
  }
  if (tracking.mode === 'excluded') {
    return { action: 'toggle-tracking', label: 'Окно скрыто', time: '', dot: 'is-idle', title: 'Активное окно в списке исключений — время не записывается' };
  }
  if (tracking.mode === 'error') {
    return { action: 'toggle-tracking', label: 'Нужна проверка', time: '', dot: 'is-idle', title: 'Проверьте источник окон в настройках' };
  }
  if (tracking.mode === 'active') {
    return { action: 'toggle-tracking', label: 'Идёт запись', time: '', dot: 'is-live', title: 'Поставить запись на паузу' };
  }
  return { action: 'toggle-tracking', label: 'Ожидание активности', time: '', dot: '', title: 'Поставить запись на паузу' };
}

function renderDock() {
  const dockRoot = document.getElementById('dock-root');
  if (!dockRoot) return;
  if (state.ui.onboarding || state.route.name === 'focus' || state.route.name === 'settings') {
    dockRoot.innerHTML = '';
    return;
  }
  const status = dockStatus();
  const manual = state.tracking?.manual;
  const focus = state.focus || { active: false };
  const now = Date.now();
  const focusTime = focus.active
    ? formatTimer(focus.endsAt ? Math.max(0, focus.endsAt - now) : Math.max(0, now - focus.startedAt))
    : '';
  dockRoot.innerHTML = `<div class="record-dock">
    <button type="button" class="dock-pill" data-action="${status.action}" title="${esc(status.title)}" aria-label="${esc(status.title)}">
      <span class="status-dot ${status.dot}"></span>
      <span class="dock-pill__title">${esc(status.label)}</span>
      ${manual ? `<span class="dock-pill__time" data-live-manual>${status.time}</span>` : ''}
    </button>
    ${manual ? `<button type="button" class="icon-btn dock-stop" data-action="manual-stop" title="Остановить задачу" aria-label="Остановить задачу">${icon('square', { size: 11 })}</button>` : ''}
    <span class="dock-divider"></span>
    <button type="button" class="dock-pill dock-pill--panel" data-action="focus-open" title="${focus.active ? 'Открыть режим фокуса' : 'Начать фокус'}" aria-label="${focus.active ? 'Открыть режим фокуса' : 'Начать фокус'}">
      ${icon('target', { size: 15 })}
      <span>${focus.active ? 'Фокус' : 'Режим фокуса'}</span>
      ${focus.active ? `<span class="dock-pill__focus-time" data-live-focus-dock>${focusTime}</span>` : `<span class="dock-pill__hint">${icon('chevron-right', { size: 14 })}</span>`}
    </button>
  </div>`;
}

function startLiveTick() {
  if (liveTickTimer) return;
  liveTickTimer = setInterval(liveTick, 1000);
}

function liveTick() {
  const now = Date.now();
  const manual = state.tracking?.manual;
  if (manual) {
    const text = formatTimer(Math.max(0, now - manual.startedAt));
    document.querySelectorAll('[data-live-manual]').forEach((element) => { element.textContent = text; });
  }
  const focus = state.focus;
  if (focus?.active) {
    const elapsed = Math.max(0, now - focus.startedAt);
    const remaining = focus.endsAt ? Math.max(0, focus.endsAt - now) : null;
    const timer = focus.endsAt ? formatTimer(remaining) : formatTimer(elapsed);
    document.querySelectorAll('[data-live-focus], [data-live-focus-dock]').forEach((element) => {
      element.textContent = timer;
    });
    document.querySelectorAll('[data-live-focus-label]').forEach((element) => {
      element.textContent = focus.endsAt ? 'осталось' : 'прошло';
    });
    const circle = document.querySelector('[data-focus-progress]');
    if (circle) {
      const circumference = Number(circle.dataset.circumference) || 0;
      const total = Number(circle.dataset.total) || 0;
      const fraction = total ? Math.max(0, Math.min(1, remaining / total)) : 1;
      circle.setAttribute('stroke-dashoffset', String(circumference * (1 - fraction)));
    }
  }
  const nowLine = document.querySelector('[data-now-line]');
  if (nowLine) {
    if (nowLine.dataset.day === todayKey()) {
      nowLine.hidden = false;
      const hourHeight = Number.parseFloat(getComputedStyle(nowLine.closest('.timeline')).getPropertyValue('--hour-h')) || 88;
      nowLine.style.top = `${(minutesOfDay(now) * hourHeight) / 60}px`;
    } else {
      nowLine.hidden = true;
    }
  }
}

async function loadRouteData(options = {}) {
  if (state.ui.onboarding) return;
  const spec = buildLoadSpec(state.route, state);
  if (!spec.entries && !spec.schedule) {
    state.data.loading = false;
    return;
  }
  const token = ++state.ui.loadToken;
  state.data.loading = true;
  const tasks = [];
  if (spec.entries) {
    tasks.push(api.entries.list({ fromKey: spec.fromKey, toKey: spec.toKey }));
  }
  if (spec.schedule && !state.data.scheduleLoaded) {
    tasks.push(api.schedule.list());
  }
  if (spec.plan) {
    tasks.push(api.plan.overview({ fromKey: spec.fromKey, toKey: spec.toKey }));
  }
  try {
    const results = await Promise.all(tasks);
    if (token !== state.ui.loadToken) return;
    let index = 0;
    if (spec.entries) {
      state.data.entries = results[index++] || [];
      state.data.entriesFromKey = spec.fromKey;
      state.data.entriesToKey = spec.toKey;
      state.data.loadedKey = spec.key;
    }
    if (spec.schedule) {
      if (!state.data.scheduleLoaded) setSchedule(results[index++] || []);
      state.data.loadedKey = spec.key;
    }
    if (spec.plan) {
      const planData = results[index++] || {};
      state.data.plan = {
        projects: planData.projects || [],
        goals: planData.goals || [],
        plans: planData.plans || [],
        loaded: true
      };
      setProjects(state.data.plan.projects);
      state.data.loadedKey = spec.key;
    }
    state.data.error = null;
  } catch (error) {
    if (token !== state.ui.loadToken) return;
    state.data.error = errorMessage(error);
  } finally {
    if (token === state.ui.loadToken) {
      state.data.loading = false;
      render();
    }
  }
}

async function loadSchedule() {
  try {
    const events = await api.schedule.list();
    setSchedule(events);
    state.data.error = null;
  } catch (error) {
    state.data.error = errorMessage(error);
  }
  render();
}

function reloadSoon() {
  if (state.ui.onboarding) return;
  const spec = buildLoadSpec(state.route, state);
  if (!spec.entries && !spec.schedule) return;
  clearTimeout(dataReloadTimer);
  dataReloadTimer = setTimeout(() => {
    loadRouteData();
  }, 320);
}

function setStatsMode(mode) {
  if (!['7', '30', '90', 'custom'].includes(mode)) return;
  const current = statsRange(state);
  state.ui.statsMode = mode;
  if (mode === 'custom') {
    state.ui.statsFrom = current.fromKey;
    state.ui.statsTo = current.toKey;
  }
  state.data.entries = [];
  state.data.loadedKey = null;
  state.data.loading = true;
  render();
  loadRouteData({ initial: true });
}

function applyStatsCustom(fromKey, toKey) {
  if (!isValidDayKey(fromKey) || !isValidDayKey(toKey)) throw new Error('Выберите корректные даты');
  if (fromKey > toKey) throw new Error('Начало периода позже окончания');
  state.ui.statsMode = 'custom';
  state.ui.statsFrom = fromKey;
  state.ui.statsTo = toKey;
  state.data.entries = [];
  state.data.loadedKey = null;
  state.data.loading = true;
  render();
  loadRouteData({ initial: true });
}

async function refreshBootstrap() {
  const boot = await api.bootstrap();
  applyBoot(boot);
  render();
}

function setLocalSetting(path, value) {
  const [section, key] = path.split('.');
  if (!state.settings?.[section]) return;
  state.settings[section][key] = value;
}

async function patchSetting(path, value) {
  const [section, key] = path.split('.');
  setLocalSetting(path, value);
  render();
  try {
    await api.settings.patch({ [section]: { [key]: value } });
    if (path === 'startup.closeToTray') {
      state.integration = await api.integration.status().catch(() => state.integration);
      render();
    }
  } catch (error) {
    await refreshBootstrap().catch(() => {});
    throw error;
  }
}

async function setTheme(theme) {
  if (!['system', 'light', 'dark'].includes(theme)) return;
  if (theme !== 'system') applyTheme(theme);
  state.settings.theme = theme;
  render();
  try {
    await api.settings.patch({ theme });
  } catch (error) {
    await refreshBootstrap().catch(() => {});
    throw error;
  }
}

async function setAccent(accent) {
  applyAccent(accent);
  state.settings.ui.accent = accent;
  render();
  try {
    await api.settings.patch({ ui: { accent } });
  } catch (error) {
    await refreshBootstrap().catch(() => {});
    throw error;
  }
}

async function completeOnboarding(enabled) {
  if (onboardingBusy) return;
  onboardingBusy = true;
  try {
    const settings = await api.onboarding.complete(enabled);
    state.settings = settings;
    state.ui.onboarding = false;
    state.route = ensureRoute();
    lastSignature = routeSignature(state.route);
    render();
    await loadRouteData({ initial: true });
    render();
    showToast(enabled ? 'Локальная запись включена' : 'Запись выключена — можно включить в настройках', {
      kind: 'success'
    });
  } catch (error) {
    showToast(errorMessage(error), { kind: 'error' });
  } finally {
    onboardingBusy = false;
  }
}

function openNewEntry(options = {}) {
  const dateKey = options.dateKey
    || (state.route.name === 'day' || state.route.name === 'schedule' ? state.route.dateKey : todayKey());
  openEntryEditor({
    dateKey,
    hour: options.hour,
    onChanged: () => loadRouteData()
  });
}

function openEditEntry(id) {
  const entry = state.data.entries.find((item) => item.id === id);
  if (!entry) {
    showToast('Запись не найдена. Обновите список.', { kind: 'warning' });
    return;
  }
  openEntryEditor({ entry, onChanged: () => loadRouteData() });
}

async function refreshProjects() {
  try {
    setProjects(await api.projects.list());
  } catch {
    // Keep the last known projects if the database is temporarily busy.
  }
}

async function reloadPlan() {
  await refreshProjects();
  if (state.route.name === 'plan') await loadRouteData();
  else render();
}

function startOnboarding() {
  state.ui.onboarding = true;
  state.ui.onboardingSlide = 0;
  state.ui.onboardingEnabled = Boolean(state.settings?.tracking?.enabled);
  render();
}

function openQuickActions() {
  const trackingEnabled = Boolean(state.settings?.tracking?.enabled);
  openCommandPalette([
    { id: 'new-entry', label: 'Новая запись', hint: 'Добавить время вручную', icon: 'plus', kbd: 'Ctrl N', keywords: 'создать добавить', run: () => openNewEntry() },
    { id: 'new-task', label: 'Начать задачу', hint: 'Записать текущее занятие', icon: 'play', keywords: 'таймер начать', run: () => openTaskDialog({ onChanged: () => loadRouteData() }) },
    { id: 'focus', label: 'Режим фокуса', hint: 'Работа без отвлечений', icon: 'target', kbd: 'Ctrl Shift F', run: () => navigate('#/focus') },
    { id: 'today', label: 'Открыть сегодня', icon: 'clock', kbd: 'T', run: () => navigate(`#/day/${todayKey()}`) },
    { id: 'stats', label: 'Статистика', hint: 'Сводка по времени', icon: 'chart', kbd: 'Ctrl 3', run: () => navigate('#/stats') },
    { id: 'insights', label: 'Инсайты', hint: 'Пульс недели и личный ритм', icon: 'flame', kbd: 'Ctrl 6', run: () => navigate('#/insights') },
    { id: 'plan', label: 'План', hint: 'Проекты, цели и блоки времени', icon: 'target', kbd: 'Ctrl 7', run: () => navigate('#/plan') },
    { id: 'schedule', label: 'Расписание', icon: 'calendar', kbd: 'Ctrl 4', run: () => navigate(`#/schedule/${todayKey()}`) },
    { id: 'journal', label: 'Журнал записей', icon: 'list', kbd: 'Ctrl 5', run: () => navigate('#/journal') },
    { id: 'export', label: 'Экспорт отчёта', hint: 'CSV, Markdown, HTML или PDF', icon: 'download', run: () => { const context = document.createElement('button'); context.dataset.context = 'stats'; openExportFromButton(context); } },
    { id: 'settings', label: 'Настройки', icon: 'sliders', kbd: 'Ctrl ,', run: () => navigate('#/settings') },
    { id: 'onboarding', label: 'Пройти знакомство заново', icon: 'sparkles', run: () => startOnboarding() },
    { id: 'theme', label: 'Переключить тему', icon: 'moon', run: () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark') },
    { id: 'tracking', label: trackingEnabled ? 'Поставить запись на паузу' : 'Включить запись', icon: trackingEnabled ? 'pause' : 'play', run: async () => { await api.tracking.setEnabled(!trackingEnabled); showToast(!trackingEnabled ? 'Запись включена' : 'Запись поставлена на паузу', { kind: 'success' }); } }
  ]);
}

async function deleteEntry(id) {
  const entry = state.data.entries.find((item) => item.id === id);
  if (!entry) return;
  await api.entries.remove({ id: entry.id, dayKey: entry.dayKey });
  await loadRouteData();
  showToast('Запись удалена', {
    kind: 'success',
    action: {
      label: 'Отменить',
      onClick: async () => {
        try {
          await api.entries.restore(entry);
          await loadRouteData();
          showToast('Запись восстановлена', { kind: 'success' });
        } catch (error) {
          showToast(errorMessage(error), { kind: 'error' });
        }
      }
    }
  });
}

function openNewEvent(dateKey) {
  openScheduleEditor({
    dateKey: dateKey || state.route.dateKey || todayKey(),
    onChanged: () => loadSchedule()
  });
}

function findEvent(id) {
  return (state.data.schedule || []).find((event) => event.id === id);
}

async function deleteEvent(id) {
  const event = findEvent(id);
  if (!event) return;
  confirmDialog({
    title: 'Удалить событие?',
    message: event.recurrence?.freq && event.recurrence.freq !== 'none'
      ? 'Все повторения этого события будут удалены из расписания.'
      : 'Событие будет удалено из расписания.',
    confirmLabel: 'Удалить',
    onConfirm: async () => {
      await api.schedule.remove({ id });
      await loadSchedule();
      showToast('Событие удалено', { kind: 'success' });
    }
  });
}

function openExportFromButton(element) {
  const context = element.dataset.context || 'entries';
  let fromKey = element.dataset.from;
  let toKey = element.dataset.to;
  let scope = 'custom';
  const savedFormat = state.settings?.export?.format;
  let format = savedFormat && savedFormat !== 'backup' && savedFormat !== 'ics' ? savedFormat : 'report-md';
  if (context === 'schedule') {
    const range = journalRange('30');
    fromKey = fromKey || range.fromKey;
    toKey = toKey || range.toKey;
    format = 'ics';
    scope = 'month';
  } else if (context === 'stats') {
    const range = statsRange(state);
    fromKey = fromKey || range.fromKey;
    toKey = toKey || range.toKey;
  } else if (context === 'journal') {
    const range = journalRange(state.ui.journal.range);
    fromKey = fromKey || range.fromKey;
    toKey = toKey || range.toKey;
  } else {
    fromKey = fromKey || todayKey();
    toKey = toKey || fromKey;
    scope = 'day';
  }
  openExportDialog({
    context,
    fromKey,
    toKey,
    anchorKey: fromKey,
    scope,
    format,
    projects: state.projects || [],
    projectId: context === 'journal' ? state.ui.journal.projectId : 'all',
    theme: state.settings?.export?.theme === 'dark' ? 'dark' : 'light'
  });
}

async function installExtension(element) {
  if (element) element.disabled = true;
  try {
    const result = await api.integration.installExtension();
    await refreshBootstrap();
    showToast(result.message || (result.active ? 'Расширение активно' : 'Расширение установлено'), {
      kind: result.active ? 'success' : 'warning',
      duration: result.active ? 5000 : 9000
    });
  } finally {
    if (element) element.disabled = false;
  }
}

async function importBackup() {
  const result = await api.export.importBackup();
  if (result?.canceled) return;
  state.data.scheduleLoaded = false;
  await refreshBootstrap();
  await loadSchedule();
  await loadRouteData({ initial: true });
  showToast(`Импортировано записей: ${result.entries || 0}`, { kind: 'success' });
}

async function handleAction(action, element) {
  switch (action) {
    case 'onboarding-next':
      if (Number(state.ui.onboardingSlide) < ONBOARDING_SLIDES.length - 1) {
        state.ui.onboardingSlide = Number(state.ui.onboardingSlide) + 1;
        render();
      } else {
        await completeOnboarding(state.ui.onboardingEnabled);
      }
      return;
    case 'onboarding-prev':
      state.ui.onboardingSlide = Math.max(0, Number(state.ui.onboardingSlide) - 1);
      render();
      return;
    case 'onboarding-skip':
      await completeOnboarding(state.ui.onboardingEnabled);
      return;
    case 'onboarding-slide':
      state.ui.onboardingSlide = Math.max(0, Math.min(ONBOARDING_SLIDES.length - 1, Number(element.dataset.slide) || 0));
      render();
      return;
    case 'restart-onboarding':
      startOnboarding();
      return;
    case 'theme-toggle': {
      const resolved = document.documentElement.dataset.theme || state.theme;
      await setTheme(resolved === 'dark' ? 'light' : 'dark');
      return;
    }
    case 'set-theme':
      await setTheme(element.dataset.value);
      return;
    case 'set-accent':
    case 'onboarding-accent':
      await setAccent(element.dataset.value);
      return;
    case 'toggle-tracking': {
      const enabled = !state.settings?.tracking?.enabled;
      await api.tracking.setEnabled(enabled);
      showToast(enabled ? 'Запись включена' : 'Запись поставлена на паузу', { kind: 'success' });
      return;
    }
    case 'manual-open':
    case 'manual-start':
      openTaskDialog({ onChanged: () => loadRouteData() });
      return;
    case 'manual-stop':
      await api.tracking.manualStop();
      await loadRouteData();
      showToast('Задача сохранена', { kind: 'success' });
      return;
    case 'focus-open':
      navigate('#/focus');
      return;
    case 'focus-stop': {
      const result = await api.focus.stop();
      state.focus = result || state.focus;
      render();
      showToast('Фокус завершён', { kind: 'success' });
      return;
    }
    case 'focus-preset': {
      const value = Number(element.dataset.value);
      const input = element.closest('form')?.querySelector('input[name="minutes"]');
      if (input) input.value = String(value);
      element.parentElement?.querySelectorAll('[data-action="focus-preset"]').forEach((button) => {
        const active = button === element;
        button.classList.toggle('is-selected', active);
        button.setAttribute('aria-pressed', String(active));
      });
      return;
    }
    case 'new-entry':
      openNewEntry();
      return;
    case 'new-project':
      openProjectEditor({ onChanged: reloadPlan });
      return;
    case 'edit-project': {
      const project = (state.data.plan?.projects || state.projects || []).find((item) => item.id === element.dataset.id);
      if (project) openProjectEditor({ project, onChanged: reloadPlan });
      return;
    }
    case 'delete-project': {
      const project = (state.data.plan?.projects || state.projects || []).find((item) => item.id === element.dataset.id);
      if (!project) return;
      confirmDialog({
        title: 'Удалить проект?',
        message: `Проект «${project.name}» будет удалён. Записи останутся, но потеряют привязку к проекту.`,
        confirmLabel: 'Удалить',
        onConfirm: async () => {
          await api.projects.remove({ id: project.id });
          await reloadPlan();
          showToast('Проект удалён', { kind: 'success' });
        }
      });
      return;
    }
    case 'new-goal':
      openGoalEditor({ onChanged: reloadPlan });
      return;
    case 'edit-goal': {
      const goal = (state.data.plan?.goals || []).find((item) => item.id === element.dataset.id);
      if (goal) openGoalEditor({ goal, onChanged: reloadPlan });
      return;
    }
    case 'delete-goal': {
      const goal = (state.data.plan?.goals || []).find((item) => item.id === element.dataset.id);
      if (!goal) return;
      confirmDialog({
        title: 'Удалить цель?',
        message: `Цель «${goal.title}» больше не будет отображаться.`,
        confirmLabel: 'Удалить',
        onConfirm: async () => {
          await api.goals.remove({ id: goal.id });
          await reloadPlan();
          showToast('Цель удалена', { kind: 'success' });
        }
      });
      return;
    }
    case 'new-plan':
      openPlanEditor({ dateKey: element.dataset.date || todayKey(), onChanged: reloadPlan });
      return;
    case 'edit-plan': {
      const plan = (state.data.plan?.plans || []).find((item) => item.id === element.dataset.id);
      if (plan) openPlanEditor({ plan, onChanged: reloadPlan });
      return;
    }
    case 'delete-plan': {
      const plan = (state.data.plan?.plans || []).find((item) => item.id === element.dataset.id);
      if (!plan) return;
      confirmDialog({
        title: 'Удалить блок?',
        message: `Блок «${plan.title}» будет удалён из плана.`,
        confirmLabel: 'Удалить',
        onConfirm: async () => {
          await api.plans.remove({ id: plan.id });
          await reloadPlan();
          showToast('Блок удалён', { kind: 'success' });
        }
      });
      return;
    }
    case 'timeline-zoom': {
      const current = Number(state.settings?.ui?.timelineZoom) || 88;
      const delta = Number(element.dataset.delta) || 0;
      const next = Math.max(64, Math.min(128, delta === 0 ? 88 : current + delta));
      const scroll = document.querySelector('.timeline__scroll');
      const anchorMinute = scroll
        ? scroll.scrollTop / ((Number.parseFloat(getComputedStyle(scroll.closest('.timeline')).getPropertyValue('--hour-h')) || 88) / 60)
        : null;
      await patchSetting('ui.timelineZoom', next);
      const nextScroll = document.querySelector('.timeline__scroll');
      if (nextScroll && anchorMinute !== null) {
        const nextHour = Number.parseFloat(getComputedStyle(nextScroll.closest('.timeline')).getPropertyValue('--hour-h')) || 88;
        nextScroll.scrollTop = Math.max(0, anchorMinute * (nextHour / 60));
      }
      return;
    }
    case 'day-mode': {
      const mode = element.dataset.value === 'list' ? 'list' : 'timeline';
      await patchSetting('ui.dayMode', mode);
      return;
    }
    case 'day-filter': {
      state.ui.dayCategoryId = element.dataset.value || 'all';
      render();
      return;
    }
    case 'timeline-now': {
      const line = document.querySelector('[data-now-line]');
      const scroll = document.querySelector('.timeline__scroll');
      if (line && scroll) {
        const top = Number.parseFloat(line.style.top) || 0;
        scroll.scrollTo({ top: Math.max(0, top - 120), behavior: 'smooth' });
      }
      return;
    }
    case 'quick-add':
      openNewEntry({ dateKey: state.route.dateKey, hour: Number(element.dataset.hour) });
      return;
    case 'edit-entry':
      openEditEntry(element.dataset.entryId);
      return;
    case 'delete-entry':
      await deleteEntry(element.dataset.entryId);
      return;
    case 'new-event':
      openNewEvent(element.dataset.date);
      return;
    case 'edit-event': {
      const event = findEvent(element.dataset.eventId);
      if (!event) {
        showToast('Событие не найдено', { kind: 'warning' });
        return;
      }
      openScheduleEditor({ event, onChanged: () => loadSchedule() });
      return;
    }
    case 'delete-event':
      await deleteEvent(element.dataset.eventId);
      return;
    case 'stats-mode':
      setStatsMode(element.dataset.value);
      return;
    case 'journal-category':
      state.ui.journal.categoryId = element.dataset.categoryId || 'all';
      state.ui.journal.limit = 120;
      if (state.route.name === 'journal') render();
      else navigate('#/journal');
      return;
    case 'clear-journal-filters':
      state.ui.journal.query = '';
      state.ui.journal.categoryId = 'all';
      state.ui.journal.source = 'all';
      state.ui.journal.limit = 120;
      render();
      return;
    case 'journal-more':
      state.ui.journal.limit += 120;
      render();
      return;
    case 'export-open':
      openExportFromButton(element);
      return;
    case 'add-category':
      openCategoryEditor({ onChanged: async () => {} });
      return;
    case 'edit-category': {
      const category = state.settings?.categories?.find((item) => item.id === element.dataset.id);
      if (category) openCategoryEditor({ category });
      return;
    }
    case 'delete-category': {
      const category = state.settings?.categories?.find((item) => item.id === element.dataset.id);
      if (!category || category.builtin || category.id === 'other') return;
      confirmDialog({
        title: 'Удалить категорию?',
        message: `Записи категории «${category.name}» будут перенесены в «Другое».`,
        confirmLabel: 'Удалить',
        onConfirm: async () => {
          const categories = state.settings.categories.filter((item) => item.id !== category.id);
          await api.settings.patch({ categories });
          showToast('Категория удалена, записи перенесены в «Другое»', { kind: 'success' });
        }
      });
      return;
    }
    case 'add-rule':
      openRuleEditor({});
      return;
    case 'edit-rule': {
      const rule = state.settings?.rules?.find((item) => item.id === element.dataset.id);
      if (rule) openRuleEditor({ rule });
      return;
    }
    case 'delete-rule': {
      const rule = state.settings?.rules?.find((item) => item.id === element.dataset.id);
      if (!rule || rule.builtin) return;
      confirmDialog({
        title: 'Удалить правило?',
        message: 'Окна больше не будут автоматически попадать в эту категорию по этому правилу.',
        confirmLabel: 'Удалить',
        onConfirm: async () => {
          const rules = state.settings.rules.filter((item) => item.id !== rule.id);
          await api.settings.patch({ rules });
          showToast('Правило удалено', { kind: 'success' });
        }
      });
      return;
    }
    case 'sample-window': {
      const status = await api.tracking.sampleNow();
      setTracking(status);
      render();
      const info = status.providerInfo;
      showToast(info?.available
        ? (status.currentTitle ? `Активное окно: ${status.currentTitle}` : 'Активное окно не определено')
        : (info?.detail || 'Источник окон недоступен'), {
        kind: info?.available ? 'success' : 'warning',
        duration: 5000
      });
      return;
    }
    case 'install-extension':
      await installExtension(element);
      return;
    case 'add-desktop-entry': {
      const result = await api.integration.addDesktopEntry();
      await refreshBootstrap();
      showToast(result.installed === false ? 'Ярлык добавлен в меню' : 'Ярлык обновлён', { kind: 'success' });
      return;
    }
    case 'open-data-folder':
      await api.data.openFolder();
      return;
    case 'backup-export': {
      const result = await api.export.backup();
      if (result?.canceled) return;
      showToast('Резервная копия сохранена', {
        kind: 'success',
        action: result.path ? { label: 'Показать', onClick: () => api.system.reveal(result.path) } : null
      });
      return;
    }
    case 'backup-import':
      await importBackup();
      return;
    case 'backup-now-automatic': {
      try {
        const result = await api.data.backupNowAutomatic();
        showToast('Автоматическая копия создана', {
          kind: 'success',
          action: result.path ? { label: 'Показать', onClick: () => api.system.reveal(result.path) } : null
        });
      } catch (error) {
        showToast(errorMessage(error), { kind: 'error' });
      }
      return;
    }
    case 'update-check': {
      try {
        const result = await api.updates.check();
        state.update = result;
        render();
        if (result?.status) showToast(result.status, { kind: result.available ? 'info' : 'success' });
      } catch (error) {
        showToast(errorMessage(error), { kind: 'error' });
      }
      return;
    }
    case 'update-install': {
      try {
        await api.updates.download();
        const result = await api.updates.status();
        state.update = result;
        render();
        if (result?.installPending) showToast(result.status || 'Обновление загружено', { kind: 'success' });
      } catch (error) {
        showToast('Не удалось скачать обновление', { kind: 'error' });
      }
      return;
    }
    case 'update-apply':
      await api.updates.install();
      return;
    case 'clear-entries': {
      const result = await api.data.clearEntries();
      if (result?.canceled) return;
      await loadRouteData({ initial: true });
      showToast('Журнал очищен', { kind: 'success' });
      return;
    }
    case 'retry-data':
      await loadRouteData();
      return;
    case 'quit-app':
      await api.app.quit();
      return;
    default:
      return;
  }
}

async function handleClick(event) {
  const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
  if (!target) return;
  if (target instanceof HTMLButtonElement && target.disabled) return;
  event.preventDefault();
  try {
    await handleAction(target.dataset.action, target);
  } catch (error) {
    console.error(error);
    showToast(errorMessage(error), { kind: 'error' });
  }
}

async function handleChange(event) {
  const target = event.target;
  if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;

  const onboardingToggle = target.closest('[data-onboarding-toggle]');
  if (onboardingToggle) {
    state.ui.onboardingEnabled = target.checked;
    return;
  }

  const integrationToggle = target.closest('[data-integration="autostart"]');
  if (integrationToggle) {
    const previous = !target.checked;
    target.disabled = true;
    try {
      const status = await api.integration.setAutostart(target.checked);
      state.integration = status;
      await refreshBootstrap();
      showToast(target.checked ? 'Автозапуск включён' : 'Автозапуск выключен', { kind: 'success' });
    } catch (error) {
      target.checked = previous;
      showToast(errorMessage(error), { kind: 'error' });
    } finally {
      target.disabled = false;
    }
    return;
  }

  const ruleToggle = target.closest('[data-rule-toggle]');
  if (ruleToggle) {
    const id = ruleToggle.dataset.ruleToggle;
    const previous = !target.checked;
    const rules = (state.settings?.rules || []).map((rule) => (
      rule.id === id ? { ...rule, enabled: target.checked } : rule
    ));
    try {
      await api.settings.patch({ rules });
    } catch (error) {
      target.checked = previous;
      showToast(errorMessage(error), { kind: 'error' });
    }
    return;
  }

  const excludeList = target.closest('[data-exclude-list]');
  if (excludeList) {
    const patterns = excludeList.value
      .split(/[\n,]+/)
      .map((value) => value.trim())
      .filter(Boolean);
    try {
      await api.settings.patch({ tracking: { excludePatterns: patterns } });
      showToast(patterns.length ? `Исключений сохранено: ${patterns.length}` : 'Список исключений очищен', { kind: 'success' });
    } catch (error) {
      showToast(errorMessage(error), { kind: 'error' });
    }
    return;
  }

  const settingElement = target.closest('[data-setting]');
  if (settingElement) {
    const path = settingElement.dataset.setting;
    const previousValue = path.endsWith('sampleSeconds') || path.endsWith('idleMinutes')
      ? Number(state.settings?.[path.split('.')[0]]?.[path.split('.')[1]])
      : target.type === 'checkbox'
        ? Boolean(state.settings?.[path.split('.')[0]]?.[path.split('.')[1]])
        : state.settings?.[path.split('.')[0]]?.[path.split('.')[1]];
    let value = target.type === 'checkbox' ? target.checked : target.value;
    if (path === 'tracking.sampleSeconds' || path === 'tracking.idleMinutes') value = Number(value);
    try {
      await patchSetting(path, value);
    } catch (error) {
      if (target.type === 'checkbox') target.checked = previousValue;
      else target.value = previousValue;
      showToast(errorMessage(error), { kind: 'error' });
    }
    return;
  }

  const filter = target.closest('[data-filter]');
  if (filter) {
    const key = filter.dataset.filter;
    if (key === 'query') return;
    state.ui.journal[key] = filter.value;
    state.ui.journal.limit = 120;
    if (key === 'range') {
      state.data.entries = [];
      state.data.loadedKey = null;
      state.data.loading = true;
      render();
      await loadRouteData({ initial: true });
    } else {
      render();
    }
  }
}

function handleInput(event) {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  if (target.dataset.filter !== 'query') return;
  if (event.isComposing) return;
  state.ui.journal.query = target.value;
  state.ui.journal.limit = 120;
  render();
}

async function handleSubmit(event) {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  if (form.closest('.modal')) return;
  event.preventDefault();
  try {
    if (form.dataset.form === 'stats-range') {
      applyStatsCustom(form.elements.from.value, form.elements.to.value);
      return;
    }
    if (form.dataset.form === 'shortcut') {
      const value = form.elements.shortcut.value.trim();
      if (!value) throw new Error('Укажите сочетание клавиш');
      await api.settings.patch({ startup: { shortcut: value } });
      showToast('Сочетание сохранено', { kind: 'success' });
      return;
    }
    if (form.dataset.form === 'focus-start') {
      const minutes = Number(form.elements.minutes.value);
      const title = form.elements.title.value.trim() || 'Фокус';
      const categoryId = form.elements.categoryId.value;
      await api.focus.start({ minutes, title, categoryId });
      showToast('Фокус начался', { kind: 'success' });
    }
  } catch (error) {
    showToast(errorMessage(error), { kind: 'error' });
  }
}

function isEditableTarget(target) {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]'));
}

function handleKeydown(event) {
  if (event.defaultPrevented) return;
  if (state.ui.onboarding) {
    if (event.key === 'ArrowRight' && !isEditableTarget(event.target)) {
      event.preventDefault();
      if (Number(state.ui.onboardingSlide) < ONBOARDING_SLIDES.length - 1) {
        state.ui.onboardingSlide = Number(state.ui.onboardingSlide) + 1;
        render();
      }
    } else if (event.key === 'ArrowLeft' && !isEditableTarget(event.target)) {
      event.preventDefault();
      state.ui.onboardingSlide = Math.max(0, Number(state.ui.onboardingSlide) - 1);
      render();
    }
    return;
  }
  if (isModalOpen()) return;
  const command = event.ctrlKey || event.metaKey;
  const key = event.key;
  if (command && key.toLowerCase() === 'k') {
    event.preventDefault();
    openQuickActions();
    return;
  }
  if (isEditableTarget(event.target)) return;
  if (command && key.toLowerCase() === 'n') {
    event.preventDefault();
    openNewEntry();
    return;
  }
  if (command && key === ',') {
    event.preventDefault();
    navigate('#/settings');
    return;
  }
  if (command && event.shiftKey && key.toLowerCase() === 'f') {
    event.preventDefault();
    navigate('#/focus');
    return;
  }
  if (command && ['1', '2', '3', '4', '5', '6', '7'].includes(key)) {
    event.preventDefault();
    const base = ['day', 'week', 'schedule'].includes(state.route.name) ? state.route.dateKey : todayKey();
    const routes = {
      1: `#/day/${base}`,
      2: `#/week/${base}`,
      3: '#/stats',
      4: `#/schedule/${base}`,
      5: '#/journal',
      6: '#/insights',
      7: '#/plan'
    };
    navigate(routes[key]);
    return;
  }
  if (command && key.toLowerCase() === 'f') {
    if (state.route.name === 'journal') {
      event.preventDefault();
      document.querySelector('[data-focus-key="journal-search"]')?.focus();
    }
    return;
  }
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const delta = key === 'ArrowLeft' ? -1 : 1;
    if (state.route.name === 'day') {
      event.preventDefault();
      navigate(`#/day/${addDays(state.route.dateKey, delta)}`);
    } else if (state.route.name === 'week') {
      event.preventDefault();
      navigate(`#/week/${addDays(state.route.dateKey, delta * 7)}`);
    } else if (state.route.name === 'schedule') {
      event.preventDefault();
      navigate(`#/schedule/${addMonths(state.route.dateKey, delta)}`);
    }
    return;
  }
  if (key.toLowerCase() === 't') {
    if (state.route.name === 'day' || state.route.name === 'week' || state.route.name === 'schedule') {
      event.preventDefault();
      navigate(`#/${state.route.name}/${todayKey()}`);
    }
  }
}

function handleEvent(event) {
  if (!state.booted) {
    earlyEvents.push(event);
    return;
  }
  switch (event.type) {
    case 'settings': {
      state.settings = event.settings;
      applyAccent(event.settings.ui?.accent);
      if (!event.settings.onboarding.done) {
        state.ui.onboarding = true;
      } else if (state.ui.onboarding) {
        state.ui.onboarding = false;
        state.route = ensureRoute();
        lastSignature = routeSignature(state.route);
        render();
        loadRouteData({ initial: true });
        return;
      }
      render();
      return;
    }
    case 'theme':
      state.theme = event.theme;
      state.themeSource = event.source;
      applyTheme(event.theme);
      return;
    case 'tracking': {
      const previousProvider = state.provider;
      setTracking(event.tracking);
      const provider = event.tracking?.providerInfo;
      if (provider) state.provider = provider;
      renderDock();
      if (state.route.name === 'settings' && provider && (
        previousProvider?.id !== provider.id
        || previousProvider?.available !== provider.available
        || previousProvider?.detail !== provider.detail
      )) {
        render();
      }
      return;
    }
    case 'focus': {
      const wasActive = state.focus?.active;
      const previous = state.focus;
      state.focus = event.focus || { active: false, lastCompleted: null };
      if (state.route.name === 'focus') render();
      else renderDock();
      if (wasActive && !state.focus.active && state.focus.lastCompleted?.completed) {
        showToast(`Фокус завершён · ${formatDuration(state.focus.lastCompleted.elapsedMs)}`, { kind: 'success' });
      } else if (wasActive && !state.focus.active && previous?.active) {
        renderDock();
      }
      return;
    }
    case 'entries':
      reloadSoon();
      return;
    case 'schedule':
      loadSchedule();
      return;
    case 'plan':
      if (state.route.name === 'plan') loadRouteData();
      else refreshProjects().then(() => render()).catch(() => {});
      return;
    case 'integration':
      state.integration = event.status;
      if (state.route.name === 'settings') render();
      return;
    case 'update':
      state.update = event;
      if (state.route.name === 'settings') render();
      return;
    case 'shortcut':
      state.shortcutRegistered = Boolean(event.registered);
      if (state.route.name === 'settings') render();
      return;
    case 'toast':
      showToast(event.message, { kind: event.kind || 'info' });
      return;
    case 'navigate':
      if (event.route) navigate(event.route);
      return;
    case 'command':
      if (event.command === 'new-entry') openNewEntry();
      else if (event.command === 'manual-start') openTaskDialog({ onChanged: () => loadRouteData() });
      else if (event.command === 'quick-actions') openQuickActions();
      else if (event.command === 'restart-onboarding') startOnboarding();
      return;
    default:
      return;
  }
}

function handleHashChange() {
  if (!state.booted) return;
  const next = parseRoute();
  const nextSignature = routeSignature(next);
  if (nextSignature === routeSignature(state.route)) return;
  state.route = next;
  if (state.ui.onboarding) return;
  state.data.entries = [];
  state.data.entriesFromKey = null;
  state.data.entriesToKey = null;
  state.data.loadedKey = null;
  state.data.error = null;
  state.data.loading = true;
  render();
  if (next.name === 'focus') {
    state.data.loading = false;
    render();
    return;
  }
  if (next.name === 'settings') {
    state.data.loading = false;
    render();
    api.integration.status().then((status) => {
      state.integration = status;
      if (state.route.name === 'settings') render();
    }).catch(() => {});
    return;
  }
  loadRouteData({ initial: true });
}

function bindEvents() {
  document.addEventListener('click', handleClick);
  document.addEventListener('change', handleChange);
  document.addEventListener('input', handleInput);
  document.addEventListener('submit', handleSubmit);
  window.addEventListener('keydown', handleKeydown);
  window.addEventListener('hashchange', handleHashChange);
  window.addEventListener('dragover', (event) => event.preventDefault());
  window.addEventListener('drop', (event) => event.preventDefault());
  window.addEventListener('error', (event) => {
    api.app.logError(`window error: ${event.message}\n${event.error?.stack || ''}`).catch(() => {});
  });
  window.addEventListener('unhandledrejection', (event) => {
    api.app.logError(`unhandled rejection: ${event.reason?.stack || event.reason}`).catch(() => {});
  });
}

async function init() {
  bindEvents();
  api.onEvent(handleEvent);
  try {
    const boot = await api.bootstrap();
    applyBoot(boot);
    for (const event of earlyEvents.splice(0)) handleEvent(event);
    state.route = ensureRoute();
    lastSignature = routeSignature(state.route);
    if (state.ui.onboarding) {
      render();
      hideSplash();
      startLiveTick();
      await api.ready().catch(() => {});
      return;
    }
    render();
    await loadRouteData({ initial: true });
    render();
    hideSplash();
    startLiveTick();
    await api.ready().catch(() => {});
  } catch (error) {
    renderFatal(error);
  }
}

init();
