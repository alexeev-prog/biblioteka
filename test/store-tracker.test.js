import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { EntryStore } from '../src/main/store.js';
import { normalizeSettings } from '../src/main/settings.js';
import { normalizeAccent } from '../src/shared/theme.js';
import { Tracker, prettifyAppName, sampleToActivity } from '../src/main/tracker.js';
import { classifyActivity, enrichWindowActivity, suggestCategory } from '../src/shared/activity.js';
import { parseWindowsOutput } from '../src/main/window-provider.js';
import { cloneDefaultCategories, cloneDefaultRules } from '../src/shared/categories.js';
import { toDayKey } from '../src/shared/date.js';

const logger = { info() {}, warn() {}, error() {} };
const categories = cloneDefaultCategories();
const rules = cloneDefaultRules();
const at = (day, hour, minute = 0) => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date, hour, minute, 0, 0).getTime();
};

test('entry store persists, updates, moves and restores entries', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'biblioteka-store-'));
  t.after(async () => fs.rm(dir, { recursive: true, force: true }));
  let now = at('2026-12-01', 12);
  const events = [];
  const store = new EntryStore({
    dir,
    logger,
    getCategories: () => categories,
    onChange: (event) => events.push(event),
    now: () => now
  });
  await store.init();
  const first = await store.add({
    title: 'Первый отчёт',
    categoryId: 'documents',
    start: at('2026-11-29', 9),
    end: at('2026-11-29', 10),
    source: 'manual'
  });
  const second = await store.add({
    title: 'Вторая задача',
    categoryId: 'dev',
    start: at('2026-11-29', 11),
    end: at('2026-11-29', 12),
    source: 'auto',
    app: 'VS Code'
  });
  assert.equal(first.dayKey, '2026-11-29');
  let list = await store.list('2026-11-29', '2026-11-29');
  assert.equal(list.length, 2);
  assert.equal(list[0].title, 'Первый отчёт');
  const updated = await store.update(first.id, { end: at('2026-11-29', 10, 30), title: 'Первый отчёт v2' }, { dayKey: first.dayKey });
  assert.equal(updated.title, 'Первый отчёт v2');
  list = await store.list('2026-11-29', '2026-11-29');
  assert.equal(list.find((entry) => entry.id === first.id).end, at('2026-11-29', 10, 30));
  const moved = await store.update(second.id, {
    start: at('2026-11-30', 9),
    end: at('2026-11-30', 10)
  }, { dayKey: second.dayKey });
  assert.equal(moved.dayKey, '2026-11-30');
  const day29 = await store.list('2026-11-29', '2026-11-29');
  const day30 = await store.list('2026-11-30', '2026-11-30');
  assert.equal(day29.length, 1);
  assert.equal(day30.length, 1);
  const removed = await store.remove(first.id, { dayKey: first.dayKey });
  assert.equal(removed.id, first.id);
  assert.equal((await store.list('2026-11-29', '2026-11-29')).length, 0);
  const restored = await store.restore(removed);
  assert.equal(restored.title, 'Первый отчёт v2');
  assert.equal((await store.list('2026-11-29', '2026-11-29')).length, 1);
  const reassigned = await store.reassignCategory(['documents'], 'other');
  assert.equal(reassigned.entries, 1);
  const afterReassign = await store.list('2026-11-29', '2026-11-29');
  assert.equal(afterReassign[0].categoryId, 'other');
  assert.ok(events.length > 0);
  const counts = await store.counts();
  assert.equal(counts.entries >= 1, true);
  await store.replaceDays([{ key: '2026-12-01', entries: [{
    id: 'import-123456',
    title: 'Импорт',
    categoryId: 'dev',
    start: at('2026-12-01', 9),
    end: at('2026-12-01', 10),
    source: 'import',
    updatedAt: now
  }] }]);
  assert.equal((await store.counts()).entries, 1);
  await store.clearAll();
  assert.equal((await store.counts()).entries, 0);
});

test('entry store quarantines a corrupt day file', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'biblioteka-corrupt-'));
  t.after(async () => fs.rm(dir, { recursive: true, force: true }));
  const store = new EntryStore({ dir, logger, getCategories: () => categories, now: () => at('2026-12-01', 12) });
  await store.init();
  await fs.writeFile(path.join(dir, 'days', '2026-11-27.json'), '{ this is not json');
  const list = await store.list('2026-11-27', '2026-11-27');
  assert.equal(list.length, 0);
  assert.equal(store.warnings.length, 1);
  const files = await fs.readdir(path.join(dir, 'days'));
  assert.ok(files.some((file) => file.includes('.corrupt-')));
  assert.ok(!files.includes('2026-11-27.json'));
});

test('settings validation keeps autostart and background consistent', () => {
  const settings = normalizeSettings({
    theme: 'neon',
    startup: { autostart: true, closeToTray: false },
    tracking: { sampleSeconds: 1, idleMinutes: 999 },
    ui: { zoom: 500 },
    categories: [{ id: 'custom-cat', name: 'Своя', color: 'violet', kind: 'work' }]
  });
  assert.equal(settings.theme, 'system');
  assert.equal(settings.startup.autostart, true);
  assert.equal(settings.startup.closeToTray, true);
  assert.equal(settings.tracking.sampleSeconds, 5);
  assert.equal(settings.tracking.idleMinutes, 120);
  assert.equal(settings.ui.zoom, 160);
  assert.equal(normalizeSettings({}).ui.zoom, 100);
  assert.equal(normalizeSettings({}).ui.accent, 'green');
  assert.equal(normalizeSettings({ ui: { accent: 'blue' } }).ui.accent, 'blue');
  assert.equal(normalizeAccent('neon'), 'green');
  assert.ok(settings.categories.some((category) => category.id === 'other'));
});

function fakeStore() {
  const entries = [];
  let counter = 0;
  return {
    entries,
    async add(input, { now }) {
      const entry = {
        id: `entry-${++counter}-test`,
        title: input.title,
        categoryId: input.categoryId,
        app: input.app || null,
        start: input.start,
        end: input.end,
        source: input.source,
        note: input.note || '',
        createdAt: now,
        updatedAt: now
      };
      entries.push(entry);
      return { ...entry, dayKey: toDayKey(input.start) };
    },
    async update(id, patch, { now }) {
      const entry = entries.find((item) => item.id === id);
      if (!entry) throw new Error('not found');
      Object.assign(entry, patch, { updatedAt: now });
      return { ...entry, dayKey: toDayKey(entry.start) };
    },
    async flush() {}
  };
}

test('tracker creates, extends and closes activity entries', async () => {
  let now = at('2026-11-29', 9);
  let idle = 0;
  let windowSample = { app: 'code', title: 'main.js — Visual Studio Code' };
  const store = fakeStore();
  const statuses = [];
  const settings = {
    tracking: { enabled: true, captureTitles: true, sampleSeconds: 20, idleMinutes: 5, provider: 'x11' },
    categories,
    rules
  };
  const tracker = new Tracker({
    store,
    getSettings: () => settings,
    getIdleSeconds: () => idle,
    getWindow: async () => windowSample,
    onStatus: (status) => statuses.push(status),
    onEntryCreated: () => {},
    onNotice: () => {},
    logger,
    now: () => now
  });
  tracker.setSettings(settings);
  await tracker.tick();
  assert.equal(store.entries.length, 1);
  assert.equal(store.entries[0].categoryId, 'dev');
  assert.equal(store.entries[0].source, 'auto');
  assert.equal(tracker.status().mode, 'active');
  now += 20_000;
  await tracker.tick();
  assert.equal(store.entries.length, 1);
  assert.equal(store.entries[0].end, now);
  now += 20_000;
  windowSample = { app: 'firefox', title: 'YouTube — Mozilla Firefox' };
  await tracker.tick();
  assert.equal(store.entries.length, 2);
  assert.equal(store.entries[1].categoryId, 'distraction');
  now += 20_000;
  idle = 400;
  await tracker.tick();
  assert.equal(store.entries.length, 2);
  assert.equal(tracker.status().mode, 'idle');
  now += 20_000;
  idle = 0;
  await tracker.tick();
  assert.equal(store.entries.length, 3);
  assert.equal(tracker.status().mode, 'active');
  now += 20_000;
  const manual = await tracker.startManual({ title: 'Созвон', categoryId: 'meetings' });
  assert.equal(tracker.status().mode, 'manual');
  assert.equal(store.entries.length, 4);
  assert.equal(manual.source, 'manual');
  now += 30_000;
  await tracker.tick();
  now += 30_000;
  await tracker.stopManual();
  assert.equal(tracker.status().mode, 'waiting');
  assert.ok(store.entries[3].end >= manual.start + 1000);
  assert.ok(statuses.some((status) => status.mode === 'manual'));
  await tracker.shutdown();
});

test('tracker uses generic entries without a window provider', async () => {
  let now = at('2026-11-29', 9);
  const store = fakeStore();
  const settings = {
    tracking: { enabled: true, captureTitles: true, sampleSeconds: 20, idleMinutes: 5, provider: 'off' },
    categories,
    rules
  };
  const tracker = new Tracker({
    store,
    getSettings: () => settings,
    getIdleSeconds: () => 0,
    getWindow: async () => null,
    onStatus: () => {},
    logger,
    now: () => now
  });
  tracker.setSettings(settings);
  await tracker.tick();
  assert.equal(store.entries.length, 1);
  assert.equal(store.entries[0].title, 'Работа за компьютером');
  assert.equal(store.entries[0].categoryId, 'other');
});

test('sample conversion and app names', () => {
  assert.equal(prettifyAppName('firefox'), 'Firefox');
  assert.equal(prettifyAppName('google-chrome'), 'Chrome');
  assert.equal(prettifyAppName('visual studio code'), 'VS Code');
  assert.equal(prettifyAppName('gnome-text-editor'), 'Текстовый редактор');
  assert.equal(prettifyAppName('ptyxis'), 'Терминал');
  const full = sampleToActivity({ app: 'code', title: 'index.js — Visual Studio Code' }, {
    captureTitles: true,
    categories,
    rules
  });
  assert.equal(full.title, 'index.js');
  assert.equal(full.app, 'VS Code');
  assert.equal(full.categoryId, 'dev');
  const privateMode = sampleToActivity({ app: 'code', title: 'index.js — Visual Studio Code' }, {
    captureTitles: false,
    categories,
    rules
  });
  assert.equal(privateMode.title, 'Работа · VS Code');
  const generic = sampleToActivity(null, { captureTitles: true, categories, rules });
  assert.equal(generic.title, 'Работа за компьютером');
});

test('window titles are turned into readable activities', () => {
  const mail = enrichWindowActivity({ app: 'Google Chrome', title: 'Inbox (5) - user@gmail.com - Gmail' });
  assert.equal(mail.kind, 'mail');
  assert.equal(mail.site, 'Gmail');
  assert.match(mail.title, /Gmail/);
  const video = enrichWindowActivity({ app: 'firefox', title: 'YouTube — Mozilla Firefox' });
  assert.equal(video.kind, 'video');
  assert.equal(video.site, 'YouTube');
  const code = enrichWindowActivity({ app: 'code', title: 'main.js — project — Visual Studio Code' });
  assert.equal(code.kind, 'code');
  assert.equal(code.title, 'main.js — project');
  const codeByCategory = classifyActivity({ app: 'VS Code', title: '', categoryId: 'dev' });
  assert.equal(codeByCategory.kind, 'code');
  assert.equal(codeByCategory.label, 'Код');
  assert.equal(prettifyAppName('chrome.exe'), 'Chrome');
});

test('auto category uses known windows and activities', () => {
  assert.equal(suggestCategory({ app: 'Zed', title: '', categories }), 'dev');
  assert.equal(suggestCategory({ app: 'Google Chrome', title: 'Inbox (5) - Gmail', categories }), 'mail');
  assert.equal(suggestCategory({ app: 'Google Chrome', title: 'PR #42 · GitHub', categories }), 'dev');
  assert.equal(suggestCategory({ app: 'Notion', title: 'План на неделю', categories }), 'documents');
  const fallback = sampleToActivity({ app: 'unknown-app', title: '' }, { captureTitles: true, categories, rules });
  assert.equal(fallback.title, 'Работа · Unknown app');
  assert.equal(fallback.categoryId, 'other');
  const learned = sampleToActivity({ app: 'unknown-app', title: 'My custom window' }, {
    captureTitles: true,
    categories,
    rules,
    learnedCategory: 'documents'
  });
  assert.equal(learned.categoryId, 'documents');
  const blank = sampleToActivity({ app: 'chrome', title: 'New Tab' }, { captureTitles: true, categories, rules });
  assert.equal(blank.title, 'Работа · Chrome');
});

test('tracker applies a learned category from the user', async () => {
  let now = at('2026-11-29', 9);
  const store = fakeStore();
  const settings = {
    tracking: { enabled: true, captureTitles: true, sampleSeconds: 20, idleMinutes: 5, provider: 'off' },
    categories,
    rules
  };
  const tracker = new Tracker({
    store,
    getSettings: () => settings,
    getIdleSeconds: () => 0,
    getWindow: async () => ({ app: 'unknown-app', title: 'My custom window' }),
    getLearnedCategory: () => 'documents',
    onStatus: () => {},
    logger,
    now: () => now
  });
  tracker.setSettings(settings);
  await tracker.tick();
  assert.equal(store.entries[0].categoryId, 'documents');
  assert.equal(tracker.status().currentKind, 'write');
});

test('Windows provider parses foreground app and title', () => {
  assert.deepEqual(parseWindowsOutput('chrome.exe\tGitHub - Pull requests\r\n'), {
    app: 'chrome.exe',
    title: 'GitHub - Pull requests'
  });
  assert.equal(parseWindowsOutput(''), null);
});

test('tracker skips windows matched by exclude patterns', async () => {
  let now = at('2026-11-29', 9);
  let windowSample = { app: 'code', title: 'main.js — Visual Studio Code' };
  const store = fakeStore();
  const settings = {
    tracking: {
      enabled: true,
      captureTitles: true,
      sampleSeconds: 20,
      idleMinutes: 5,
      provider: 'x11',
      excludePatterns: ['1password', 'банк']
    },
    categories,
    rules
  };
  const tracker = new Tracker({
    store,
    getSettings: () => settings,
    getIdleSeconds: () => 0,
    getWindow: async () => windowSample,
    onStatus: () => {},
    logger,
    now: () => now
  });
  tracker.setSettings(normalizeSettings(settings));
  await tracker.tick();
  assert.equal(store.entries.length, 1);
  assert.equal(tracker.status().mode, 'active');

  now += 20_000;
  windowSample = { app: '1Password', title: 'Vault — 1Password' };
  await tracker.tick();
  assert.equal(store.entries.length, 1);
  assert.equal(tracker.status().mode, 'excluded');
  assert.equal(store.entries[0].end, now);

  now += 20_000;
  windowSample = { app: 'chrome', title: 'Сбербанк Онлайн — Google Chrome' };
  await tracker.tick();
  assert.equal(store.entries.length, 1);
  assert.equal(tracker.status().mode, 'excluded');

  now += 20_000;
  windowSample = { app: 'firefox', title: 'GitHub — Pull requests' };
  await tracker.tick();
  assert.equal(store.entries.length, 2);
  assert.equal(tracker.status().mode, 'active');
});

test('settings normalize tracking exclusion list', () => {
  const normalized = normalizeSettings({ tracking: { excludePatterns: '1password, Банк\nбанк, личное' } });
  assert.deepEqual(normalized.tracking.excludePatterns, ['1password', 'банк', 'личное']);
  const fallback = normalizeSettings({});
  assert.deepEqual(fallback.tracking.excludePatterns, []);
});
