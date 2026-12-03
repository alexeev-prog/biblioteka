import {
  addDays,
  endOfDayMs,
  formatDayShort,
  formatTime,
  formatWeekRange,
  isToday,
  startOfDayMs,
  startOfWeek,
  todayKey
} from '../../../shared/date.js';
import { getCategory } from '../../../shared/categories.js';
import { computeSummary } from '../../../shared/stats.js';
import { formatCount, formatDuration, formatPercent } from '../../../shared/format.js';
import { bigDuration, categoryClass, esc, pageHead } from '../dom.js';
import { icon } from '../icons.js';
import { mascot } from '../mascot.js';
import { planRange } from '../ranges.js';

function overlapMs(entry, fromMs, toMs) {
  return Math.max(0, Math.min(Number(entry.end), toMs) - Math.max(Number(entry.start), fromMs));
}

function projectRows(projects, entries, fromMs, toMs) {
  return projects.map((project) => {
    const ms = entries
      .filter((entry) => entry.projectId === project.id)
      .reduce((sum, entry) => sum + overlapMs(entry, fromMs, toMs), 0);
    const targetMs = (Number(project.targetMinutes) || 0) * 60_000;
    return { project, ms, targetMs, percent: targetMs ? Math.min(100, (ms / targetMs) * 100) : 0 };
  }).sort((a, b) => b.ms - a.ms);
}

function goalProgress(goal, entries, fromMs, toMs) {
  const start = goal.scope === 'day' ? startOfDayMs(todayKey()) : fromMs;
  const end = goal.scope === 'day' ? endOfDayMs(todayKey()) : toMs;
  const relevant = entries.filter((entry) => {
    if (goal.projectId && entry.projectId !== goal.projectId) return false;
    if (!goal.projectId && goal.categoryId && entry.categoryId !== goal.categoryId) return false;
    return true;
  });
  const ms = relevant.reduce((sum, entry) => sum + overlapMs(entry, start, end), 0);
  const targetMs = Math.max(1, (Number(goal.targetMinutes) || 0) * 60_000);
  return { ms, targetMs, percent: Math.min(100, (ms / targetMs) * 100), remaining: Math.max(0, targetMs - ms) };
}

function planActual(plan, entries) {
  return entries.reduce((sum, entry) => {
    if (plan.projectId && entry.projectId !== plan.projectId) return sum;
    if (!plan.projectId && plan.categoryId && entry.categoryId !== plan.categoryId) return sum;
    return sum + overlapMs(entry, plan.start, plan.end);
  }, 0);
}

function projectCard({ project, ms, targetMs, percent }, categories) {
  const category = getCategory(categories, project.categoryId) || null;
  return `<article class="project-card ${categoryClass(project.color)}">
    <div class="project-card__head">
      <span class="project-card__dot"></span>
      <button type="button" class="project-card__name" data-action="edit-project" data-id="${esc(project.id)}">${esc(project.name)}</button>
      <span class="badge ${project.status === 'active' ? 'badge--accent' : ''}">${project.status === 'paused' ? 'пауза' : project.status === 'archived' ? 'архив' : 'активен'}</span>
      <button type="button" class="icon-btn icon-btn--danger" data-action="delete-project" data-id="${esc(project.id)}" title="Удалить проект" aria-label="Удалить проект">${icon('trash', { size: 13 })}</button>
    </div>
    <div class="project-card__time">${formatDuration(ms)}${targetMs ? `<span>из ${formatDuration(targetMs)}</span>` : '<span>без цели</span>'}</div>
    <div class="project-card__bar"><span style="width:${Math.max(2, percent)}%"></span></div>
    <div class="project-card__meta">${project.deadline ? `до ${esc(formatDayShort(project.deadline))}` : 'без дедлайна'}${category ? ` · ${esc(category.name)}` : ''}</div>
  </article>`;
}

function goalRow(goal, progress, projects) {
  const project = projects.find((item) => item.id === goal.projectId);
  return `<div class="goal-row">
    <div class="goal-row__head">
      <span class="goal-row__title">${esc(goal.title)}</span>
      <strong>${formatDuration(progress.ms)} <em>/ ${formatDuration(progress.targetMs)}</em></strong>
      <button type="button" class="icon-btn" data-action="edit-goal" data-id="${esc(goal.id)}" title="Изменить цель" aria-label="Изменить цель">${icon('pencil', { size: 13 })}</button>
      <button type="button" class="icon-btn icon-btn--danger" data-action="delete-goal" data-id="${esc(goal.id)}" title="Удалить цель" aria-label="Удалить цель">${icon('trash', { size: 13 })}</button>
    </div>
    <div class="goal-row__bar"><span style="width:${Math.max(2, progress.percent)}%"></span></div>
    <div class="goal-row__meta"><span>${goal.scope === 'day' ? 'на день' : 'на неделю'}${project ? ` · ${esc(project.name)}` : ''}</span><span>${Math.round(progress.percent)}%${progress.remaining ? ` · осталось ${formatDuration(progress.remaining)}` : ' · готово'}</span></div>
  </div>`;
}

function planDay(dayKey, plans, entries, categories, projects) {
  const dayPlans = plans.filter((plan) => plan.dayKey === dayKey);
  const today = isToday(dayKey);
  return `<section class="plan-day ${today ? 'is-today' : ''}">
    <div class="plan-day__head"><strong>${today ? 'Сегодня' : esc(formatDayShort(dayKey))}</strong><span>${dayPlans.length ? `${formatDuration(dayPlans.reduce((sum, plan) => sum + (plan.end - plan.start), 0))} запланировано` : 'свободно'}</span><button type="button" class="icon-btn" data-action="new-plan" data-date="${dayKey}" title="Добавить блок" aria-label="Добавить блок">${icon('plus', { size: 13 })}</button></div>
    ${dayPlans.length ? dayPlans.map((plan) => {
      const category = getCategory(categories, plan.categoryId) || { color: 'slate', name: 'Другое' };
      const project = projects.find((item) => item.id === plan.projectId);
      const actual = planActual(plan, entries);
      return `<button type="button" class="plan-row ${categoryClass(category.color)} ${plan.status !== 'planned' ? `is-${plan.status}` : ''}" data-action="edit-plan" data-id="${esc(plan.id)}">
        <span class="plan-row__time">${formatTime(plan.start)}<small>${formatTime(plan.end)}</small></span>
        <span class="plan-row__body"><strong>${esc(plan.title)}</strong><small>${esc(project?.name || category.name)}${plan.status === 'done' ? ' · сделано' : plan.status === 'skipped' ? ' · пропущено' : ''}</small></span>
        <span class="plan-row__actual">${actual ? `факт ${formatDuration(actual)}` : '—'}</span>
      </button>`;
    }).join('') : `<button type="button" class="plan-empty-slot" data-action="new-plan" data-date="${dayKey}">${icon('plus', { size: 13 })}Запланировать время</button>`}
  </section>`;
}

export function renderPlan(state) {
  const range = planRange();
  const categories = state.settings?.categories || [];
  const now = Date.now();
  const projects = state.data.plan?.projects || state.projects || [];
  const goals = state.data.plan?.goals || [];
  const plans = state.data.plan?.plans || [];
  const entries = state.data.entries || [];
  const summary = computeSummary(entries, {
    categories,
    now,
    fromMs: startOfDayMs(range.fromKey),
    toMs: endOfDayMs(range.toKey)
  });
  const projectStats = projectRows(projects, entries, startOfDayMs(range.fromKey), endOfDayMs(range.toKey));
  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(startOfWeek(todayKey()), index));
  const registeredMs = plans.reduce((sum, plan) => sum + (plan.end - plan.start), 0);
  const header = pageHead({
    eyebrow: `Планирование · ${formatWeekRange(range.fromKey)}`,
    title: 'План',
    subtitle: 'Проекты, цели и время, которое вы хотите защитить',
    tools: `<button type="button" class="btn btn-secondary btn-sm" data-action="new-project">${icon('plus', { size: 14 })}Проект</button><button type="button" class="btn btn-primary btn-sm" data-action="new-plan" data-date="${todayKey()}">${icon('plus', { size: 14 })}Блок времени</button>`
  });

  return {
    html: `<div class="plan-view view" data-view="plan">
      ${header}
      ${state.data.error ? `<div class="error-banner">${icon('alert', { size: 15 })} ${esc(state.data.error)}</div>` : ''}
      <div class="stats-kpis plan-kpis">
        <div class="kpi"><div class="kpi__label">${icon('target', { size: 13 })} Запланировано</div><div class="kpi__value">${formatDuration(registeredMs)}</div><div class="kpi__delta">${formatCount(plans.length, 'блок', 'блока', 'блоков')} на неделе</div></div>
        <div class="kpi"><div class="kpi__label">${icon('clock', { size: 13 })} Факт за неделю</div><div class="kpi__value">${formatDuration(summary.totalMs)}</div><div class="kpi__delta">${formatCount(summary.activeDays, 'активный день', 'активных дня', 'активных дней')}</div></div>
        <div class="kpi"><div class="kpi__label">${icon('folder', { size: 13 })} Проекты</div><div class="kpi__value">${projects.filter((project) => project.status === 'active').length}</div><div class="kpi__delta">${projects.length} всего</div></div>
        <div class="kpi"><div class="kpi__label">${icon('flame', { size: 13 })} Цели</div><div class="kpi__value">${goals.filter((goal) => goal.active).length}</div><div class="kpi__delta">${goals.length ? 'следим за прогрессом' : 'можно добавить'}</div></div>
      </div>
      <div class="plan-layout">
        <div class="plan-main">
          <section class="card plan-projects">
            <div class="card-head"><div class="card-title">${icon('folder', { size: 15 })} Проекты</div><button type="button" class="btn btn-secondary btn-sm" data-action="new-project">${icon('plus', { size: 13 })}Проект</button></div>
            ${projectStats.length ? `<div class="project-grid">${projectStats.map((item) => projectCard(item, categories)).join('')}</div>` : `<div class="plan-empty">${icon('folder', { size: 22 })}<p>Создайте проект, чтобы связывать с ним записи и видеть прогресс.</p><button type="button" class="btn btn-primary btn-sm" data-action="new-project">${icon('plus', { size: 13 })}Первый проект</button></div>`}
          </section>
          <section class="card plan-week">
            <div class="card-head"><div class="card-title">${icon('calendar-days', { size: 15 })} Блоки времени</div><span class="card-sub">${formatWeekRange(range.fromKey)}</span></div>
            <div class="plan-days">${weekDays.map((day) => planDay(day, plans, entries, categories, projects)).join('')}</div>
          </section>
        </div>
        <aside class="plan-side">
          <section class="card plan-goals">
            <div class="card-head"><div class="card-title">${icon('target', { size: 15 })} Цели</div><button type="button" class="icon-btn" data-action="new-goal" title="Новая цель" aria-label="Новая цель">${icon('plus', { size: 14 })}</button></div>
            ${goals.length ? `<div class="goal-list">${goals.map((goal) => goalRow(goal, goalProgress(goal, entries, startOfDayMs(range.fromKey), endOfDayMs(range.toKey)), projects)).join('')}</div>` : `<div class="plan-empty plan-empty--small">${icon('target', { size: 22 })}<p>Цель задаёт ориентир: например, 10 часов фокуса в неделю.</p><button type="button" class="btn btn-secondary btn-sm" data-action="new-goal">${icon('plus', { size: 13 })}Добавить цель</button></div>`}
          </section>
          <section class="card plan-fact">
            <div class="card-head"><div class="card-title">${icon('chart', { size: 15 })} План и факт</div></div>
            <div class="big-time" style="margin-bottom:8px">${bigDuration(summary.totalMs)}</div>
            <p class="stat-insight">Записано за неделю. ${registeredMs ? `В плане — ${formatDuration(registeredMs)}.` : 'Добавьте блоки, чтобы сравнивать намерение с реальностью.'}</p>
            <div class="mini-rows">
              <div class="mini-row"><span>Проектов с активностью</span><strong>${projectStats.filter((item) => item.ms > 0).length}</strong></div>
              <div class="mini-row"><span>Среднее на проект</span><strong>${projectStats.length ? formatDuration(summary.totalMs / projectStats.length) : '—'}</strong></div>
            </div>
            <a class="link" href="#/insights">Посмотреть ритм недели ${icon('arrow-up-right', { size: 12 })}</a>
          </section>
        </aside>
      </div>
    </div>`
  };
}
