import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { SqliteEntryStore } from '../src/main/sqlite-store.js';
import { cloneDefaultCategories } from '../src/shared/categories.js';

const logger = { info() {}, warn() {}, error() {} };
const categories = cloneDefaultCategories();
const at = (hour, minute = 0) => new Date(2026, 11, 3, hour, minute, 0, 0).getTime();
const legacyAt = (hour, minute = 0) => new Date(2026, 10, 29, hour, minute, 0, 0).getTime();

test('sqlite store migrates legacy JSON and keeps entries/projects', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'biblioteka-sqlite-'));
  await fs.mkdir(path.join(dir, 'days'), { recursive: true });
  await fs.writeFile(path.join(dir, 'days', '2026-11-29.json'), JSON.stringify({
    version: 1,
    key: '2026-11-29',
    entries: [{
      id: 'legacy-1',
      title: 'Старая запись',
      categoryId: 'dev',
      start: legacyAt(10),
      end: legacyAt(11),
      source: 'manual',
      app: 'VS Code',
      note: '',
      createdAt: legacyAt(10),
      updatedAt: legacyAt(11)
    }]
  }));
  const store = new SqliteEntryStore({ dir, logger, getCategories: () => categories, now: () => at(12) });
  await store.init();
  // Windows keeps the database file locked until the handle is closed, so the
  // cleanup hook must close the store before removing the temp directory.
  t.after(async () => {
    store.close();
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  const legacy = await store.list('2026-11-29', '2026-11-29');
  assert.equal(legacy.length, 1);
  assert.equal(legacy[0].title, 'Старая запись');

  const project = await store.addProject({ name: 'Релиз 3.0', color: 'blue', targetMinutes: 2400 });
  assert.equal(project.name, 'Релиз 3.0');
  const entry = await store.add({
    title: 'Собрал план',
    categoryId: 'dev',
    projectId: project.id,
    start: at(12, 10),
    end: at(12, 40),
    source: 'manual'
  }, { now: at(13) });
  assert.equal(entry.projectId, project.id);
  assert.equal((await store.list('2026-12-03', '2026-12-03'))[0].projectId, project.id);
  assert.equal((await store.counts()).entries, 2);

  const goal = await store.addGoal({ title: 'Фокус недели', scope: 'week', targetMinutes: 600, projectId: project.id });
  assert.equal(goal.projectId, project.id);
  const plan = await store.addPlan({ title: 'Планирование', start: at(14), end: at(15), projectId: project.id, categoryId: 'dev' });
  assert.equal((await store.listPlans(at(13), at(16))).length, 1);
  assert.equal(plan.projectId, project.id);

  assert.equal(store.learnCategory(entry, 'documents'), true);
  assert.equal(store.suggestCategory({ app: 'VS Code', title: 'Собрал план' }), 'documents');

  const removed = await store.removeProject(project.id);
  assert.equal(removed.id, project.id);
  assert.equal((await store.getEntry(entry.id)).projectId, null);
  assert.equal((await store.listGoals())[0].projectId, null);
  assert.equal((await store.listPlans())[0].projectId, null);
});

test('sqlite store replaces and clears days without reviving old rows', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'biblioteka-sqlite-replace-'));
  const store = new SqliteEntryStore({ dir, logger, getCategories: () => categories, now: () => at(18) });
  await store.init();
  t.after(async () => {
    store.close();
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  await store.add({ title: 'Первая', categoryId: 'other', start: at(9), end: at(10), source: 'manual' }, { now: at(11) });
  const result = await store.replaceDays([{ key: '2026-12-03', entries: [{
    id: 'import-123456',
    title: 'Импорт',
    categoryId: 'dev',
    start: at(11),
    end: at(12),
    source: 'import'
  }] }]);
  assert.deepEqual(result, { days: 1, entries: 1 });
  const list = await store.list('2026-12-03', '2026-12-03');
  assert.equal(list.length, 1);
  assert.equal(list[0].title, 'Импорт');
  await store.clearAll();
  assert.equal((await store.counts()).entries, 0);
});

test('sqlite store exports and imports planning data', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'biblioteka-sqlite-planning-'));
  const store = new SqliteEntryStore({ dir, logger, getCategories: () => categories, now: () => at(18) });
  await store.init();
  t.after(async () => {
    store.close();
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const project = await store.addProject({ name: 'Экспорт', color: 'green', targetMinutes: 120 });
  await store.addGoal({ title: 'Цель', scope: 'week', targetMinutes: 60, projectId: project.id });
  await store.addPlan({ title: 'Блок', start: at(9), end: at(10), projectId: project.id, categoryId: 'dev' });
  const exported = await store.exportPlanning();
  assert.equal(exported.projects.length, 1);
  assert.equal(exported.goals.length, 1);
  assert.equal(exported.plans.length, 1);
  await store.removeProject(project.id);
  assert.equal((await store.listProjects()).length, 0);
  const imported = await store.importPlanning(exported);
  assert.deepEqual(imported, { projects: 1, goals: 1, plans: 1 });
  assert.equal((await store.listProjects())[0].name, 'Экспорт');
  assert.equal((await store.listPlans()).length, 1);
});
