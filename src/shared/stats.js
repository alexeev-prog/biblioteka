import { addDays, endOfDayMs, startOfDayMs, toDayKey, weekdayIndex } from './date.js';
import { formatDuration, pluralRu } from './format.js';
import { categoryMap } from './categories.js';
import { clipEntry } from './entry.js';

const FOCUS_GAP_MS = 5 * 60_000;
const MINUTE = 60_000;

function emptyDay(key) {
  return { key, totalMs: 0, count: 0, byCategory: new Map() };
}

function addToCategory(map, category, ms) {
  const current = map.get(category.id);
  if (current) {
    current.ms += ms;
    current.count += 1;
  } else {
    map.set(category.id, {
      id: category.id,
      name: category.name,
      color: category.color,
      kind: category.kind,
      ms,
      count: 1
    });
  }
}

function addToProject(map, entry, project, ms) {
  if (!project) return;
  const current = map.get(project.id);
  if (current) {
    current.ms += ms;
    current.count += 1;
  } else {
    map.set(project.id, {
      id: project.id,
      name: project.name,
      color: project.color || 'slate',
      ms,
      count: 1
    });
  }
}

function splitEntryDays(entry, now) {
  const out = [];
  const end = Math.min(Number(entry.end) || now, now);
  let cursor = Number(entry.start) || 0;
  let guard = 0;
  while (cursor < end && guard < 8) {
    const key = toDayKey(cursor);
    const boundary = Math.min(end, endOfDayMs(key));
    if (!(boundary > cursor)) break;
    out.push({ key, start: cursor, end: boundary });
    cursor = boundary;
    guard += 1;
  }
  return out;
}

function addToHours(entry, fromMs, toMs, byHour, byWeekdayHour) {
  let cursor = Math.max(entry.start, fromMs);
  let guard = 0;
  while (cursor < toMs && guard < 48) {
    const date = new Date(cursor);
    const nextHour = new Date(cursor);
    nextHour.setMinutes(60, 0, 0);
    const boundary = Math.min(toMs, nextHour.getTime(), entry.end);
    if (!(boundary > cursor)) break;
    const ms = boundary - cursor;
    const hour = date.getHours();
    const weekday = weekdayIndex(toDayKey(cursor));
    byHour[hour] += ms;
    byWeekdayHour[weekday][hour] += ms;
    cursor = boundary;
    guard += 1;
  }
}

export function computeSummary(entries, options = {}) {
  const {
    categories = [],
    projects = [],
    now = Date.now(),
    fromMs = 0,
    toMs = now
  } = options;
  const catMap = categoryMap(categories);
  const projectMap = new Map();
  for (const project of projects || []) projectMap.set(project.id, project);
  const list = Array.isArray(entries) ? entries : [];
  const byCategory = new Map();
  const byApp = new Map();
  const byProject = new Map();
  const byDay = new Map();
  const byHour = Array.from({ length: 24 }, () => 0);
  const byWeekdayHour = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  const clippedEntries = [];
  const distractionEntries = [];
  let totalMs = 0;
  let workMs = 0;
  let neutralMs = 0;
  let distractionMs = 0;
  let projectMs = 0;
  let firstStart = Infinity;
  let lastEnd = -Infinity;
  let longestEntry = null;
  let longestEntryMs = 0;

  for (const entry of list) {
    const clipped = clipEntry(entry, fromMs, toMs, now);
    if (!clipped) continue;
    const ms = clipped.end - clipped.start;
    const category = catMap.get(entry.categoryId) || {
      id: entry.categoryId || 'other',
      name: 'Без категории',
      color: 'slate',
      kind: 'neutral'
    };
    const project = projectMap.get(entry.projectId) || null;
    clippedEntries.push({ ...entry, start: clipped.start, end: clipped.end, _ms: ms, _category: category });
    totalMs += ms;
    if (category.kind === 'distraction') distractionMs += ms;
    else if (category.kind === 'neutral') neutralMs += ms;
    else workMs += ms;
    if (project) projectMs += ms;
    addToProject(byProject, entry, project, ms);
    firstStart = Math.min(firstStart, clipped.start);
    lastEnd = Math.max(lastEnd, clipped.end);
    if (ms > longestEntryMs) {
      longestEntryMs = ms;
      longestEntry = { ...entry, start: clipped.start, end: clipped.end, _ms: ms };
    }
    addToCategory(byCategory, category, ms);
    const appName = entry.app ? entry.app : 'Без приложения';
    const appCurrent = byApp.get(appName);
    if (appCurrent) {
      appCurrent.ms += ms;
      appCurrent.count += 1;
    } else {
      byApp.set(appName, { app: appName, ms, count: 1 });
    }
    for (const part of splitEntryDays(clipped, now)) {
      let day = byDay.get(part.key);
      if (!day) {
        day = emptyDay(part.key);
        byDay.set(part.key, day);
      }
      const partMs = part.end - part.start;
      day.totalMs += partMs;
      day.count += 1;
      addToCategory(day.byCategory, category, partMs);
    }
    addToHours(clipped, fromMs, toMs, byHour, byWeekdayHour);
    if (category.kind === 'distraction') {
      distractionEntries.push({ ...entry, start: clipped.start, end: clipped.end, _ms: ms, _category: category });
    }
  }

  const categoriesList = [...byCategory.values()].sort((a, b) => b.ms - a.ms);
  const apps = [...byApp.values()].sort((a, b) => b.ms - a.ms);
  const projectsList = [...byProject.values()].sort((a, b) => b.ms - a.ms);
  const startKey = toDayKey(fromMs);
  const endKey = toDayKey(Math.max(fromMs, toMs - 1));
  const dayList = [];
  const guardKeys = new Set();
  if (startKey && endKey && startKey <= endKey) {
    let cursor = startKey;
    let guard = 0;
    while (cursor <= endKey && guard < 400) {
      guardKeys.add(cursor);
      const found = byDay.get(cursor) || emptyDay(cursor);
      dayList.push({
        key: cursor,
        totalMs: found.totalMs,
        count: found.count,
        byCategory: [...found.byCategory.values()].sort((a, b) => b.ms - a.ms)
      });
      cursor = addDays(cursor, 1);
      guard += 1;
    }
  }
  for (const [key, day] of byDay.entries()) {
    if (guardKeys.has(key)) continue;
    dayList.push({
      key,
      totalMs: day.totalMs,
      count: day.count,
      byCategory: [...day.byCategory.values()].sort((a, b) => b.ms - a.ms)
    });
  }
  dayList.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  const distractionRollup = new Map();
  for (const item of distractionEntries) {
    const label = item.title || item.app || 'Отвлечение';
    const current = distractionRollup.get(label);
    if (current) {
      current.ms += item._ms;
      current.count += 1;
    } else {
      distractionRollup.set(label, {
        title: label,
        app: item.app,
        categoryId: item.categoryId,
        ms: item._ms,
        count: 1
      });
    }
  }
  const distractionItems = [...distractionRollup.values()].sort((a, b) => b.ms - a.ms);

  clippedEntries.sort((a, b) => a.start - b.start || a.end - b.end);
  const focus = computeLongestFocus(clippedEntries, catMap);

  const activeDays = dayList.filter((day) => day.totalMs > 0).length;
  const averagePerActiveDay = activeDays ? totalMs / activeDays : 0;
  const peakHour = byHour.reduce((best, value, index) => (value > byHour[best] ? index : best), 0);

  return {
    fromMs,
    toMs,
    totalMs,
    workMs,
    neutralMs,
    distractionMs,
    projectMs,
    count: clippedEntries.length,
    switches: Math.max(0, clippedEntries.length - 1),
    firstStart: Number.isFinite(firstStart) ? firstStart : null,
    lastEnd: Number.isFinite(lastEnd) ? lastEnd : null,
    byCategory: categoriesList,
    byApp: apps,
    byProject: projectsList,
    byDay: dayList,
    byHour,
    byWeekdayHour,
    longestEntry: longestEntry ? {
      id: longestEntry.id,
      title: longestEntry.title,
      categoryId: longestEntry.categoryId,
      ms: longestEntry._ms,
      start: longestEntry.start,
      end: longestEntry.end
    } : null,
    focus: {
      ms: focus.ms,
      title: focus.title,
      categoryId: focus.categoryId,
      entries: focus.entries
    },
    distractions: {
      count: distractionEntries.length,
      ms: distractionMs,
      items: distractionItems,
      entries: distractionEntries.map((item) => ({
        id: item.id,
        title: item.title,
        app: item.app,
        categoryId: item.categoryId,
        start: item.start,
        end: item.end,
        ms: item._ms
      }))
    },
    activeDays,
    averagePerActiveDay,
    peakHour,
    longestFocusMs: focus.ms,
    entries: clippedEntries.map((entry) => {
      const { _ms, _category, ...rest } = entry;
      return rest;
    })
  };
}

function computeLongestFocus(clippedEntries, catMap) {
  let best = { ms: 0, title: '', categoryId: null, entries: [] };
  let chain = [];
  let chainMs = 0;
  let chainStart = null;
  let chainEnd = null;

  const flush = () => {
    if (chainMs > best.ms) {
      const dominant = chain.reduce((max, item) => (item._ms > max._ms ? item : max), chain[0]);
      best = {
        ms: chainMs,
        title: dominant?.title || '',
        categoryId: dominant?.categoryId || null,
        entries: chain.map((item) => ({ ...item }))
      };
    }
    chain = [];
    chainMs = 0;
    chainStart = null;
    chainEnd = null;
  };

  for (const entry of clippedEntries) {
    const category = catMap.get(entry.categoryId);
    const isBreak = category && category.kind === 'distraction';
    const gap = chainEnd === null ? 0 : entry.start - chainEnd;
    if (isBreak || chainStart === null || gap > FOCUS_GAP_MS) {
      flush();
      if (isBreak) continue;
    }
    chain.push(entry);
    chainMs += entry._ms;
    chainStart = chainStart === null ? entry.start : chainStart;
    chainEnd = entry.end;
  }
  flush();
  return best;
}

export function daySummary(entries, dayKey, categories, now = Date.now()) {
  return computeSummary(entries, {
    categories,
    now,
    fromMs: startOfDayMs(dayKey),
    toMs: endOfDayMs(dayKey)
  });
}

export function categorySegments(summary) {
  const total = summary.totalMs;
  if (!total) return [];
  return summary.byCategory
    .filter((item) => item.ms > 0)
    .map((item) => ({
      ...item,
      percent: (item.ms / total) * 100
    }));
}

export function buildDayInsight(summary, options = {}) {
  const { live = false } = options;
  if (!summary.totalMs) {
    return 'Пока нет записей. Включите запись или добавьте задачу вручную.';
  }
  const top = summary.byCategory[0];
  const sentences = [];
  if (top) {
    if (top.kind === 'distraction') {
      sentences.push(`Больше всего времени ушло на «${top.name.toLowerCase()}»: ${formatDuration(top.ms)}.`);
    } else {
      sentences.push(`Главное за день — «${top.name}»: ${formatDuration(top.ms)}.`);
    }
  }
  if (summary.focus.ms >= 15 * MINUTE && summary.focus.title && summary.focus.title !== top?.name) {
    sentences.push(`Дольше всего без перерыва — «${summary.focus.title}», ${formatDuration(summary.focus.ms)}.`);
  }
  if (summary.distractions.count > 0) {
    sentences.push(`Отвлечений: ${summary.distractions.count} ${pluralRu(summary.distractions.count, 'раз', 'раза', 'раз')} на ${formatDuration(summary.distractions.ms)}.`);
  } else if (summary.totalMs >= 60 * MINUTE) {
    sentences.push('Без отвлечений — хороший темп.');
  }
  if (live && sentences.length > 2) return sentences.slice(0, 2).join(' ');
  return sentences.join(' ');
}

export function describeFocus(summary) {
  if (!summary.focus.ms) return 'Пока нет длинных отрезков без перерыва.';
  return `Дольше всего без перерыва: ${formatDuration(summary.focus.ms)}`;
}

export function mergeSummaries(summaries) {
  const result = {
    totalMs: 0,
    workMs: 0,
    neutralMs: 0,
    distractionMs: 0,
    projectMs: 0,
    count: 0,
    switches: 0,
    byCategory: new Map(),
    byProject: new Map(),
    byDay: new Map(),
    byHour: Array.from({ length: 24 }, () => 0),
    distractions: { count: 0, ms: 0, items: [] },
    focus: { ms: 0, title: '', entries: [] }
  };
  for (const summary of summaries) {
    result.totalMs += summary.totalMs;
    result.workMs += summary.workMs;
    result.neutralMs += summary.neutralMs;
    result.distractionMs += summary.distractionMs;
    result.projectMs += summary.projectMs || 0;
    result.count += summary.count;
    result.switches += summary.switches;
    for (const item of summary.byCategory) {
      const current = result.byCategory.get(item.id);
      if (current) {
        current.ms += item.ms;
        current.count += item.count;
      } else {
        result.byCategory.set(item.id, { ...item });
      }
    }
    for (const item of summary.byProject || []) {
      const current = result.byProject.get(item.id);
      if (current) {
        current.ms += item.ms;
        current.count += item.count;
      } else {
        result.byProject.set(item.id, { ...item });
      }
    }
    for (const day of summary.byDay) {
      const current = result.byDay.get(day.key);
      if (current) {
        current.totalMs += day.totalMs;
        current.count += day.count;
      } else {
        result.byDay.set(day.key, { ...day, byCategory: [...day.byCategory] });
      }
    }
    summary.byHour.forEach((value, index) => { result.byHour[index] += value; });
    result.distractions.count += summary.distractions.count;
    result.distractions.ms += summary.distractions.ms;
    result.distractions.items.push(...summary.distractions.items);
    if (summary.focus.ms > result.focus.ms) result.focus = summary.focus;
  }
  result.byCategory = [...result.byCategory.values()].sort((a, b) => b.ms - a.ms);
  result.byProject = [...result.byProject.values()].sort((a, b) => b.ms - a.ms);
  result.byDay = [...result.byDay.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
  return result;
}
