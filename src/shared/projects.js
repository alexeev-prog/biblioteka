import { COLOR_KEYS } from './categories.js';
import { isValidDayKey, todayKey } from './date.js';
import { makeId, sanitizeNote, sanitizeText, ValidationError } from './entry.js';
import { RE_ID } from './constants.js';

export const PROJECT_STATUSES = Object.freeze(['active', 'paused', 'archived']);
export const PROJECT_COLOR_KEYS = Object.freeze(COLOR_KEYS);

function idOrNew(value) {
  const id = String(value || '');
  return RE_ID.test(id) ? id : makeId();
}

export function normalizeProject(input = {}, { now = Date.now(), id = null } = {}) {
  const name = sanitizeText(input.name, 80);
  if (!name) throw new ValidationError('Укажите название проекта', 'name');
  const color = PROJECT_COLOR_KEYS.includes(input.color) ? input.color : 'teal';
  const status = PROJECT_STATUSES.includes(input.status) ? input.status : 'active';
  const targetMinutes = Math.min(10_000, Math.max(0, Math.trunc(Number(input.targetMinutes) || 0)));
  const deadline = isValidDayKey(input.deadline) ? input.deadline : null;
  return {
    id: idOrNew(input.id || id),
    name,
    color,
    status,
    description: sanitizeNote(input.description || '', 500),
    targetMinutes,
    deadline,
    createdAt: Number.isFinite(Number(input.createdAt)) ? Number(input.createdAt) : now,
    updatedAt: now
  };
}

export function normalizeGoal(input = {}, { now = Date.now(), id = null, categories = [] } = {}) {
  const title = sanitizeText(input.title, 120);
  if (!title) throw new ValidationError('Укажите название цели', 'title');
  const scope = input.scope === 'day' ? 'day' : 'week';
  const targetMinutes = Math.min(10_080, Math.max(5, Math.trunc(Number(input.targetMinutes) || (scope === 'day' ? 120 : 600))));
  const categoryIds = new Set(categories.map((category) => category.id));
  return {
    id: idOrNew(input.id || id),
    title,
    scope,
    targetMinutes,
    projectId: RE_ID.test(String(input.projectId || '')) ? input.projectId : null,
    categoryId: categoryIds.has(input.categoryId) ? input.categoryId : null,
    active: input.active !== false,
    createdAt: Number.isFinite(Number(input.createdAt)) ? Number(input.createdAt) : now,
    updatedAt: now
  };
}

export function normalizeTimeBlock(input = {}, { now = Date.now(), id = null, categories = [] } = {}) {
  const title = sanitizeText(input.title, 160);
  if (!title) throw new ValidationError('Укажите название блока', 'title');
  const start = Math.round(Number(input.start));
  const end = Math.round(Number(input.end));
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    throw new ValidationError('Укажите корректное время блока', 'time');
  }
  if (end - start > 24 * 60 * 60_000) throw new ValidationError('Блок не может длиться больше 24 часов', 'time');
  const categoryIds = new Set(categories.map((category) => category.id));
  return {
    id: idOrNew(input.id || id),
    title,
    start,
    end,
    dayKey: todayKey(start),
    projectId: RE_ID.test(String(input.projectId || '')) ? input.projectId : null,
    categoryId: categoryIds.has(input.categoryId) ? input.categoryId : 'other',
    note: sanitizeNote(input.note || '', 1000),
    status: ['planned', 'done', 'skipped'].includes(input.status) ? input.status : 'planned',
    createdAt: Number.isFinite(Number(input.createdAt)) ? Number(input.createdAt) : now,
    updatedAt: now
  };
}

export function projectMap(projects) {
  return new Map((projects || []).map((project) => [project.id, project]));
}

export function projectName(projects, id) {
  return projectMap(projects).get(id)?.name || '';
}
