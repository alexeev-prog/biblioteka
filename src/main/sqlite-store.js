import fs from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_VERSION } from '../shared/constants.js';
import { addDays, endOfDayMs, isValidDayKey, startOfDayMs, toDayKey } from '../shared/date.js';
import {
  normalizeEntry,
  normalizeEntryPatch,
  normalizeStoredEntry,
  ValidationError
} from '../shared/entry.js';
import { enrichWindowActivity } from '../shared/activity.js';
import {
  normalizeGoal,
  normalizeProject,
  normalizeTimeBlock
} from '../shared/projects.js';
import { ensureDir } from './fs-utils.js';

const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.json$/;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category_id TEXT NOT NULL,
  project_id TEXT,
  start INTEGER NOT NULL,
  end INTEGER NOT NULL,
  source TEXT NOT NULL,
  app TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS entries_range ON entries(start, end);
CREATE INDEX IF NOT EXISTS entries_project ON entries(project_id);
CREATE INDEX IF NOT EXISTS entries_category ON entries(category_id);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  status TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  target_minutes INTEGER NOT NULL DEFAULT 0,
  deadline TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  scope TEXT NOT NULL,
  target_minutes INTEGER NOT NULL,
  project_id TEXT,
  category_id TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS time_blocks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  start INTEGER NOT NULL,
  end INTEGER NOT NULL,
  project_id TEXT,
  category_id TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'planned',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS time_blocks_range ON time_blocks(start, end);
CREATE TABLE IF NOT EXISTS category_feedback (
  signature TEXT PRIMARY KEY,
  category_id TEXT NOT NULL,
  hits INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);
`;

function rowToEntry(row) {
  return {
    id: row.id,
    title: row.title,
    categoryId: row.category_id,
    projectId: row.project_id || null,
    start: Number(row.start),
    end: Number(row.end),
    source: row.source,
    app: row.app || null,
    note: row.note || '',
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    dayKey: toDayKey(Number(row.start))
  };
}

function rowToProject(row) {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    status: row.status,
    description: row.description || '',
    targetMinutes: Number(row.target_minutes) || 0,
    deadline: row.deadline || null,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at)
  };
}

function rowToGoal(row) {
  return {
    id: row.id,
    title: row.title,
    scope: row.scope,
    targetMinutes: Number(row.target_minutes) || 0,
    projectId: row.project_id || null,
    categoryId: row.category_id || null,
    active: Boolean(row.active),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at)
  };
}

function rowToPlan(row) {
  return {
    id: row.id,
    title: row.title,
    start: Number(row.start),
    end: Number(row.end),
    projectId: row.project_id || null,
    categoryId: row.category_id,
    note: row.note || '',
    status: row.status,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    dayKey: toDayKey(Number(row.start))
  };
}

function signatureFor({ title, app }) {
  const activity = enrichWindowActivity({ title, app });
  const value = activity.site || activity.title || '';
  if (!value || /^работа(?:\s|$)/i.test(value)) return '';
  return value.toLowerCase().slice(0, 180);
}

export class SqliteEntryStore {
  constructor({ dir, logger, getCategories, onChange, onPlanChange, now }) {
    this.dir = dir;
    this.file = path.join(dir, 'biblioteka.db');
    this.daysDir = path.join(dir, 'days');
    this.logger = logger;
    this.getCategories = getCategories || (() => []);
    this.onChange = onChange || (() => {});
    this.onPlanChange = onPlanChange || (() => {});
    this.now = now || (() => Date.now());
    this.db = null;
    this.warnings = [];
    this.mutationQueue = Promise.resolve();
  }

  _warn(message) {
    if (this.warnings.includes(message) || this.warnings.length >= 12) return;
    this.warnings.push(message);
    this.logger?.warn(message);
  }

  async init() {
    await ensureDir(this.dir);
    this.db = new DatabaseSync(this.file);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    this.db.exec(SCHEMA);
    await this._migrateJson();
    return this;
  }

  _insertEntry(entry) {
    this.db.prepare(`
      INSERT OR IGNORE INTO entries
        (id, title, category_id, project_id, start, end, source, app, note, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      entry.id,
      entry.title,
      entry.categoryId,
      entry.projectId || null,
      entry.start,
      entry.end,
      entry.source,
      entry.app || null,
      entry.note || '',
      entry.createdAt,
      entry.updatedAt
    );
  }

  async _migrateJson() {
    if (this.db.prepare('SELECT value FROM meta WHERE key = ?').get('json_migrated')) return;
    let files = [];
    try {
      files = (await fs.readdir(this.daysDir)).filter((name) => DAY_FILE.test(name)).sort();
    } catch {
      files = [];
    }
    const count = Number(this.db.prepare('SELECT COUNT(*) AS count FROM entries').get().count) || 0;
    let imported = 0;
    if (!count && files.length) {
      this.db.exec('BEGIN');
      try {
        for (const name of files) {
          try {
            const raw = JSON.parse(await fs.readFile(path.join(this.daysDir, name), 'utf8'));
            for (const value of Array.isArray(raw?.entries) ? raw.entries : []) {
              const entry = normalizeStoredEntry(value, { categories: this.getCategories() });
              if (!entry) continue;
              this._insertEntry(entry);
              imported += 1;
            }
          } catch (error) {
            this._warn(`Не удалось перенести день ${name} в SQLite`);
            this.logger?.warn(`Миграция ${name}`, error);
          }
        }
        this.db.exec('COMMIT');
      } catch (error) {
        this.db.exec('ROLLBACK');
        this.logger?.error('Миграция JSON в SQLite не завершена', error);
        this._warn('Не удалось полностью перенести старые записи в SQLite. JSON-файлы сохранены.');
      }
    }
    this.db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run('json_migrated', '1');
    if (imported) {
      this.logger?.info(`В SQLite перенесено записей: ${imported}`);
      this.onChange({ action: 'migrate', dayKeys: [] });
    }
  }

  _mutate(task) {
    const run = this.mutationQueue.catch(() => {}).then(task);
    this.mutationQueue = run.catch(() => {});
    return run;
  }

  _entry(id) {
    const row = this.db.prepare('SELECT * FROM entries WHERE id = ?').get(id);
    return row ? rowToEntry(row) : null;
  }

  async list(fromKey, toKey, options = {}) {
    if (!isValidDayKey(fromKey) || !isValidDayKey(toKey)) throw new Error('Некорректный диапазон дат');
    if (fromKey > toKey) return [];
    const rows = this.db.prepare(`
      SELECT * FROM entries WHERE start < ? AND end > ? ORDER BY start ASC, created_at ASC
    `).all(endOfDayMs(toKey), startOfDayMs(fromKey));
    return rows.map(rowToEntry);
  }

  async getEntry(id, options = {}) {
    return this._entry(id);
  }

  async add(input, options = {}) {
    return this._mutate(async () => {
      const now = options.now || this.now();
      const entry = normalizeEntry(input, {
        categories: this.getCategories(),
        now,
        preserveCreatedAt: options.preserveCreatedAt !== false
      });
      if (this._entry(entry.id)) throw new Error('Запись с таким идентификатором уже существует');
      this._insertEntry(entry);
      const saved = this._entry(entry.id);
      this.onChange({ action: 'add', dayKeys: [saved.dayKey], entry: saved });
      return saved;
    });
  }

  async update(id, patch, options = {}) {
    return this._mutate(async () => {
      const previous = this._entry(id);
      if (!previous) throw new Error('Запись не найдена');
      const now = options.now || this.now();
      const updated = normalizeEntryPatch(patch, previous, { categories: this.getCategories(), now });
      this.db.prepare(`
        UPDATE entries SET title = ?, category_id = ?, project_id = ?, start = ?, end = ?,
          source = ?, app = ?, note = ?, updated_at = ? WHERE id = ?
      `).run(
        updated.title,
        updated.categoryId,
        updated.projectId || null,
        updated.start,
        updated.end,
        updated.source,
        updated.app || null,
        updated.note || '',
        updated.updatedAt,
        updated.id
      );
      const saved = this._entry(id);
      const dayKeys = [...new Set([previous.dayKey, saved.dayKey])];
      this.onChange({ action: 'update', dayKeys, entry: saved });
      return saved;
    });
  }

  async remove(id, options = {}) {
    return this._mutate(async () => {
      const entry = this._entry(id);
      if (!entry) throw new Error('Запись не найдена');
      this.db.prepare('DELETE FROM entries WHERE id = ?').run(id);
      this.onChange({ action: 'delete', dayKeys: [entry.dayKey], entry });
      return entry;
    });
  }

  async restore(input, options = {}) {
    return this._mutate(async () => {
      const now = options.now || this.now();
      const entry = normalizeEntry({
        ...input,
        source: input.source || 'manual'
      }, { categories: this.getCategories(), now, preserveCreatedAt: true });
      if (!this._entry(entry.id)) this._insertEntry(entry);
      const saved = this._entry(entry.id);
      this.onChange({ action: 'add', dayKeys: [saved.dayKey], entry: saved });
      return saved;
    });
  }

  async allDays() {
    const rows = this.db.prepare('SELECT * FROM entries ORDER BY start ASC, created_at ASC').all();
    const days = new Map();
    for (const row of rows) {
      const entry = rowToEntry(row);
      if (!days.has(entry.dayKey)) days.set(entry.dayKey, []);
      days.get(entry.dayKey).push({ ...entry, dayKey: undefined });
    }
    return [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, entries]) => ({
      key,
      entries: entries.map(({ dayKey, ...entry }) => entry)
    }));
  }

  async counts() {
    const rows = this.db.prepare('SELECT start FROM entries').all();
    const entries = rows.length;
    return { entries, days: new Set(rows.map((row) => toDayKey(Number(row.start)))).size };
  }

  async replaceDays(days) {
    return this._mutate(async () => {
      this.db.exec('BEGIN');
      try {
        this.db.exec('DELETE FROM entries');
        let count = 0;
        const keys = new Set();
        for (const day of Array.isArray(days) ? days : []) {
          for (const raw of Array.isArray(day?.entries) ? day.entries : []) {
            const entry = normalizeStoredEntry(raw, { categories: this.getCategories() });
            if (!entry) continue;
            this._insertEntry(entry);
            keys.add(toDayKey(entry.start));
            count += 1;
          }
        }
        this.db.exec('COMMIT');
        this.onChange({ action: 'replace', dayKeys: [...keys] });
        return { days: keys.size, entries: count };
      } catch (error) {
        this.db.exec('ROLLBACK');
        throw error;
      }
    });
  }

  async reassignCategory(fromIds, toId = 'other') {
    const ids = [...new Set(Array.isArray(fromIds) ? fromIds : [fromIds])].filter(Boolean);
    if (!ids.length) return { entries: 0, days: [] };
    return this._mutate(async () => {
      const now = this.now();
      const list = this.db.prepare(`SELECT id, start FROM entries WHERE category_id IN (${ids.map(() => '?').join(',')})`).all(...ids);
      this.db.prepare(`UPDATE entries SET category_id = ?, updated_at = ? WHERE category_id IN (${ids.map(() => '?').join(',')})`).run(toId, now, ...ids);
      const dayKeys = [...new Set(list.map((row) => toDayKey(Number(row.start))))];
      if (list.length) this.onChange({ action: 'update', dayKeys, entry: null });
      return { entries: list.length, days: dayKeys };
    });
  }

  async clearAll() {
    return this._mutate(async () => {
      this.db.exec('DELETE FROM entries');
      this.onChange({ action: 'clear', dayKeys: [] });
      return { ok: true };
    });
  }

  async exportPlanning() {
    const projects = await this.listProjects();
    const goals = await this.listGoals();
    const plans = await this.listPlans();
    return { projects, goals, plans };
  }

  async importPlanning(planning = {}) {
    return this._mutate(async () => {
      const projects = Array.isArray(planning.projects) ? planning.projects : [];
      const goals = Array.isArray(planning.goals) ? planning.goals : [];
      const plans = Array.isArray(planning.plans) ? planning.plans : [];
      this.db.exec('BEGIN');
      try {
        this.db.exec('DELETE FROM time_blocks; DELETE FROM goals; DELETE FROM projects;');
        let projectCount = 0;
        let goalCount = 0;
        let planCount = 0;
        for (const raw of projects) {
          try {
            const project = normalizeProject(raw, { now: this.now(), id: raw.id });
            this.db.prepare(`
              INSERT INTO projects (id, name, color, status, description, target_minutes, deadline, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(project.id, project.name, project.color, project.status, project.description, project.targetMinutes, project.deadline, project.createdAt, project.updatedAt);
            projectCount += 1;
          } catch (error) {
            this.logger?.warn('Пропущен проект из резервной копии', error);
          }
        }
        for (const raw of goals) {
          try {
            const goal = normalizeGoal(raw, { now: this.now(), id: raw.id, categories: this.getCategories() });
            this.db.prepare(`
              INSERT INTO goals (id, title, scope, target_minutes, project_id, category_id, active, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(goal.id, goal.title, goal.scope, goal.targetMinutes, goal.projectId, goal.categoryId, goal.active ? 1 : 0, goal.createdAt, goal.updatedAt);
            goalCount += 1;
          } catch (error) {
            this.logger?.warn('Пропущена цель из резервной копии', error);
          }
        }
        for (const raw of plans) {
          try {
            const plan = normalizeTimeBlock(raw, { now: this.now(), id: raw.id, categories: this.getCategories() });
            this.db.prepare(`
              INSERT INTO time_blocks (id, title, start, end, project_id, category_id, note, status, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(plan.id, plan.title, plan.start, plan.end, plan.projectId, plan.categoryId, plan.note, plan.status, plan.createdAt, plan.updatedAt);
            planCount += 1;
          } catch (error) {
            this.logger?.warn('Пропущен блок из резервной копии', error);
          }
        }
        this.db.exec('COMMIT');
        this.onPlanChange({ action: 'import', projects: projectCount, goals: goalCount, plans: planCount });
        return { projects: projectCount, goals: goalCount, plans: planCount };
      } catch (error) {
        this.db.exec('ROLLBACK');
        throw error;
      }
    });
  }

  async listProjects() {
    return this.db.prepare('SELECT * FROM projects ORDER BY CASE status WHEN \'active\' THEN 0 WHEN \'paused\' THEN 1 ELSE 2 END, name COLLATE NOCASE').all().map(rowToProject);
  }

  async addProject(input) {
    return this._mutate(async () => {
      const project = normalizeProject(input, { now: this.now() });
      this.db.prepare(`
        INSERT INTO projects (id, name, color, status, description, target_minutes, deadline, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(project.id, project.name, project.color, project.status, project.description, project.targetMinutes, project.deadline, project.createdAt, project.updatedAt);
      this.onPlanChange({ action: 'project-add', project });
      return project;
    });
  }

  async updateProject(id, patch) {
    return this._mutate(async () => {
      const current = this.db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
      if (!current) throw new Error('Проект не найден');
      const project = normalizeProject({ ...rowToProject(current), ...(patch || {}), id }, { now: this.now() });
      this.db.prepare(`
        UPDATE projects SET name = ?, color = ?, status = ?, description = ?, target_minutes = ?, deadline = ?, updated_at = ? WHERE id = ?
      `).run(project.name, project.color, project.status, project.description, project.targetMinutes, project.deadline, project.updatedAt, id);
      this.onPlanChange({ action: 'project-update', project });
      return project;
    });
  }

  async removeProject(id) {
    return this._mutate(async () => {
      const project = this.db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
      if (!project) throw new Error('Проект не найден');
      this.db.exec('BEGIN');
      try {
        this.db.prepare('UPDATE entries SET project_id = NULL WHERE project_id = ?').run(id);
        this.db.prepare('UPDATE time_blocks SET project_id = NULL WHERE project_id = ?').run(id);
        this.db.prepare('UPDATE goals SET project_id = NULL WHERE project_id = ?').run(id);
        this.db.prepare('DELETE FROM projects WHERE id = ?').run(id);
        this.db.exec('COMMIT');
      } catch (error) {
        this.db.exec('ROLLBACK');
        throw error;
      }
      const removed = rowToProject(project);
      this.onPlanChange({ action: 'project-remove', project: removed });
      return removed;
    });
  }

  async listGoals() {
    return this.db.prepare('SELECT * FROM goals ORDER BY active DESC, created_at ASC').all().map(rowToGoal);
  }

  async addGoal(input) {
    return this._mutate(async () => {
      const goal = normalizeGoal(input, { now: this.now(), categories: this.getCategories() });
      this.db.prepare(`
        INSERT INTO goals (id, title, scope, target_minutes, project_id, category_id, active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(goal.id, goal.title, goal.scope, goal.targetMinutes, goal.projectId, goal.categoryId, goal.active ? 1 : 0, goal.createdAt, goal.updatedAt);
      this.onPlanChange({ action: 'goal-add', goal });
      return goal;
    });
  }

  async updateGoal(id, patch) {
    return this._mutate(async () => {
      const current = this.db.prepare('SELECT * FROM goals WHERE id = ?').get(id);
      if (!current) throw new Error('Цель не найдена');
      const goal = normalizeGoal({ ...rowToGoal(current), ...(patch || {}), id }, { now: this.now(), categories: this.getCategories() });
      this.db.prepare(`
        UPDATE goals SET title = ?, scope = ?, target_minutes = ?, project_id = ?, category_id = ?, active = ?, updated_at = ? WHERE id = ?
      `).run(goal.title, goal.scope, goal.targetMinutes, goal.projectId, goal.categoryId, goal.active ? 1 : 0, goal.updatedAt, id);
      this.onPlanChange({ action: 'goal-update', goal });
      return goal;
    });
  }

  async removeGoal(id) {
    return this._mutate(async () => {
      const current = this.db.prepare('SELECT * FROM goals WHERE id = ?').get(id);
      if (!current) throw new Error('Цель не найдена');
      this.db.prepare('DELETE FROM goals WHERE id = ?').run(id);
      const goal = rowToGoal(current);
      this.onPlanChange({ action: 'goal-remove', goal });
      return goal;
    });
  }

  async listPlans(fromMs, toMs) {
    let rows;
    if (Number.isFinite(Number(fromMs)) && Number.isFinite(Number(toMs))) {
      rows = this.db.prepare('SELECT * FROM time_blocks WHERE start < ? AND end > ? ORDER BY start ASC').all(Number(toMs), Number(fromMs));
    } else {
      rows = this.db.prepare('SELECT * FROM time_blocks ORDER BY start ASC').all();
    }
    return rows.map(rowToPlan);
  }

  async addPlan(input) {
    return this._mutate(async () => {
      const plan = normalizeTimeBlock(input, { now: this.now(), categories: this.getCategories() });
      this.db.prepare(`
        INSERT INTO time_blocks (id, title, start, end, project_id, category_id, note, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(plan.id, plan.title, plan.start, plan.end, plan.projectId, plan.categoryId, plan.note, plan.status, plan.createdAt, plan.updatedAt);
      this.onPlanChange({ action: 'plan-add', plan });
      return plan;
    });
  }

  async updatePlan(id, patch) {
    return this._mutate(async () => {
      const current = this.db.prepare('SELECT * FROM time_blocks WHERE id = ?').get(id);
      if (!current) throw new Error('Блок не найден');
      const plan = normalizeTimeBlock({ ...rowToPlan(current), ...(patch || {}), id }, { now: this.now(), categories: this.getCategories() });
      this.db.prepare(`
        UPDATE time_blocks SET title = ?, start = ?, end = ?, project_id = ?, category_id = ?, note = ?, status = ?, updated_at = ? WHERE id = ?
      `).run(plan.title, plan.start, plan.end, plan.projectId, plan.categoryId, plan.note, plan.status, plan.updatedAt, id);
      this.onPlanChange({ action: 'plan-update', plan });
      return plan;
    });
  }

  async removePlan(id) {
    return this._mutate(async () => {
      const current = this.db.prepare('SELECT * FROM time_blocks WHERE id = ?').get(id);
      if (!current) throw new Error('Блок не найден');
      this.db.prepare('DELETE FROM time_blocks WHERE id = ?').run(id);
      const plan = rowToPlan(current);
      this.onPlanChange({ action: 'plan-remove', plan });
      return plan;
    });
  }

  learnCategory(entry, categoryId) {
    const categoryIds = new Set(this.getCategories().map((category) => category.id));
    if (!categoryIds.has(categoryId)) return false;
    const signature = signatureFor(entry);
    if (!signature) return false;
    const now = this.now();
    this.db.prepare(`
      INSERT INTO category_feedback (signature, category_id, hits, updated_at)
      VALUES (?, ?, 1, ?)
      ON CONFLICT(signature) DO UPDATE SET category_id = excluded.category_id, hits = hits + 1, updated_at = excluded.updated_at
    `).run(signature, categoryId, now);
    return true;
  }

  suggestCategory({ title = '', app = '' } = {}) {
    const signature = signatureFor({ title, app });
    if (!signature) return null;
    const row = this.db.prepare('SELECT category_id FROM category_feedback WHERE signature = ? ORDER BY hits DESC LIMIT 1').get(signature);
    if (!row) return null;
    return this.getCategories().some((category) => category.id === row.category_id) ? row.category_id : null;
  }

  async flush() {
    await this.mutationQueue.catch(() => {});
  }

  close() {
    try {
      this.db?.close();
    } catch {
      // already closed
    }
    this.db = null;
  }
}
