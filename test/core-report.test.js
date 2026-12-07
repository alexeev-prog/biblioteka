import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inferCategory,
  cloneDefaultCategories,
  cloneDefaultRules,
  sanitizePatterns,
  validateCategories
} from '../src/shared/categories.js';
import {
  cleanWindowTitle,
  clipEntry,
  normalizeEntry,
  normalizeStoredEntry
} from '../src/shared/entry.js';
import {
  buildCsv,
  buildHtmlReport,
  buildIcs,
  buildMarkdownReport,
  buildReportContext,
  normalizeProjectFilter
} from '../src/shared/report.js';
import { startOfDayMs } from '../src/shared/date.js';
import { isExcludedActivity, normalizeExcludePatterns } from '../src/shared/activity.js';

const categories = cloneDefaultCategories();
const rules = cloneDefaultRules();

test('category inference follows rules order', () => {
  assert.equal(inferCategory(categories, rules, { title: 'GitHub — pull request', app: 'google-chrome' }), 'dev');
  assert.equal(inferCategory(categories, rules, { title: 'YouTube — видео', app: 'firefox' }), 'distraction');
  assert.equal(inferCategory(categories, rules, { title: 'Новый макет', app: 'Figma' }), 'design');
  assert.equal(inferCategory(categories, rules, { title: 'Входящие', app: 'Thunderbird' }), 'mail');
  assert.equal(inferCategory(categories, rules, { title: 'Неизвестно', app: 'SomeApp' }), 'other');
  const custom = [{ id: 'research', field: 'title', patterns: ['arxiv'], categoryId: 'documents', enabled: true, builtin: false }];
  assert.equal(inferCategory(categories, [...custom, ...rules], { title: 'arxiv.org paper', app: 'firefox' }), 'documents');
});

test('categories and patterns are sanitized', () => {
  assert.deepEqual(sanitizePatterns(' Figma,  Figma ,notion, '), ['figma', 'notion']);
  const normalized = validateCategories([
    { id: 'custom', name: '  Мои дела  ', color: 'bad', kind: 'bad' },
    { id: 'custom', name: 'Дубликат', color: 'green', kind: 'work' }
  ]);
  assert.equal(normalized[0].name, 'Мои дела');
  assert.equal(normalized[0].color, 'slate');
  assert.equal(normalized[0].kind, 'work');
  assert.ok(normalized.some((category) => category.id === 'other'));
  assert.equal(new Set(normalized.map((category) => category.id)).size, normalized.length);
  const defaults = validateCategories(cloneDefaultCategories());
  assert.equal(defaults.length, categories.length);
  assert.ok(defaults.some((category) => category.id === 'dev'));
  assert.ok(defaults.some((category) => category.id === 'mail'));
});

test('entry validation and title cleanup', () => {
  const now = new Date(2026, 10, 29, 18, 0).getTime();
  const entry = normalizeEntry({
    title: '  Отчёт  ',
    categoryId: 'documents',
    start: now - 3_600_000,
    end: now,
    source: 'manual',
    note: '  текст  '
  }, { categories, now });
  assert.equal(entry.title, 'Отчёт');
  assert.equal(entry.note, 'текст');
  assert.equal(entry.source, 'manual');
  assert.throws(() => normalizeEntry({ title: '', start: now - 1000, end: now }, { categories, now }), /название/i);
  assert.throws(() => normalizeEntry({ title: 'x', start: now - 1000, end: now + 180_000 }, { categories, now }), /будущем/i);
  assert.throws(() => normalizeEntry({ title: 'x', start: now - 90_000_000, end: now }, { categories, now }), /24/);
  assert.equal(cleanWindowTitle('main.js — Mozilla Firefox', 'firefox'), 'main.js');
  assert.equal(cleanWindowTitle('Inbox — Thunderbird', 'thunderbird'), 'Inbox');
  const clipped = clipEntry({ start: now - 3_600_000, end: now + 3_600_000 }, now - 1_800_000, now + 1_800_000, now);
  assert.equal(clipped.end, now);
  assert.equal(clipped.start, now - 1_800_000);
  const stored = normalizeStoredEntry({
    id: 'entry-123456',
    title: 'x',
    categoryId: 'missing',
    start: now - 1000,
    end: now,
    updatedAt: now
  }, { categories });
  assert.equal(stored.categoryId, 'other');
});

test('CSV, Markdown and HTML reports', () => {
  const now = new Date(2026, 10, 29, 18, 0).getTime();
  const start = new Date(2026, 10, 29, 9, 0).getTime();
  const entries = [
    {
      id: 'entry-123456',
      title: '<script>alert(1)</script> Отчёт',
      categoryId: 'documents',
      start,
      end: now,
      source: 'manual',
      app: 'LibreOffice',
      note: 'Строка; с "кавычками"\nи переводом',
      createdAt: start,
      updatedAt: now
    }
  ];
  const context = buildReportContext({
    entries,
    categories,
    fromKey: '2026-11-29',
    toKey: '2026-11-29',
    now
  });
  const csv = buildCsv(context);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.match(csv, /Дата;Начало;Окончание/);
  assert.match(csv, /"Строка; с ""кавычками""\nи переводом"/);
  const markdown = buildMarkdownReport(context);
  assert.match(markdown, /# Biblioteka — 29 ноября 2026/);
  assert.match(markdown, /Всего: \*\*9 ч\*\*/);
  const html = buildHtmlReport(context);
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /<!doctype html>/);
  assert.match(html, /Библиотека|Biblioteka/);
  const ics = buildIcs({
    events: [{
      id: 'ev-test-123',
      title: 'Встреча; с запятой, и точкой',
      note: 'Текст',
      categoryId: 'meetings',
      startDate: '2026-11-29',
      startTime: '10:00',
      durationMin: 45,
      reminderMin: 10,
      recurrence: { freq: 'none', interval: 1, weekdays: [], until: null },
      createdAt: start,
      updatedAt: now
    }],
    categories,
    fromKey: '2026-11-29',
    toKey: '2026-11-29',
    now
  });
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /BEGIN:VEVENT/);
  assert.match(ics, /SUMMARY:Встреча\\;/);
  assert.match(ics, /TRIGGER:-PT10M/);
  assert.ok(ics.includes('\r\n'));
});

test('empty report is valid', () => {
  const now = Date.now();
  const context = buildReportContext({
    entries: [],
    categories,
    fromKey: '2026-11-29',
    toKey: '2026-11-29',
    now
  });
  assert.match(buildMarkdownReport(context), /За выбранный период записей нет/);
  assert.match(buildHtmlReport(context), /В выбранном периоде нет записей/);
  assert.match(buildCsv(context), /^﻿Дата;/);
  assert.equal(startOfDayMs('2026-11-29') < now, true);
});

test('project filter treats "all" as no filter', () => {
  assert.equal(normalizeProjectFilter('all'), '');
  assert.equal(normalizeProjectFilter(''), '');
  assert.equal(normalizeProjectFilter('   '), '');
  assert.equal(normalizeProjectFilter(null), '');
  assert.equal(normalizeProjectFilter(undefined), '');
  assert.equal(normalizeProjectFilter('proj-1'), 'proj-1');
  assert.equal(normalizeProjectFilter(' proj-2 '), 'proj-2');
});

test('exclude patterns are normalized and matched', () => {
  assert.deepEqual(normalizeExcludePatterns('1password, Банк\nбанк,, личное'), ['1password', 'банк', 'личное']);
  assert.deepEqual(normalizeExcludePatterns([]), []);
  assert.equal(isExcludedActivity({ app: '1Password', title: 'Vault' }, ['1password']), true);
  assert.equal(isExcludedActivity({ app: 'Chrome', title: 'Сбербанк Онлайн' }, ['1password']), false);
  assert.equal(isExcludedActivity({ app: 'Chrome', title: 'Личный чат' }, [' личное, чат ']), true);
  assert.equal(isExcludedActivity({ app: 'Chrome', title: 'Работа' }, []), false);
});
