import {
  addDays,
  diffCalendarDays,
  endOfWeek,
  isValidDayKey,
  monthEnd,
  monthStart,
  startOfWeek,
  todayKey
} from '../../shared/date.js';

export function previousRange(fromKey, toKey) {
  const length = diffCalendarDays(fromKey, toKey) + 1;
  const prevTo = addDays(fromKey, -1);
  const prevFrom = addDays(prevTo, -(length - 1));
  return { prevFromKey: prevFrom, prevToKey: prevTo, length };
}

export function weekRange(anchorKey) {
  const start = startOfWeek(anchorKey);
  const end = endOfWeek(anchorKey);
  const { prevFromKey, prevToKey } = previousRange(start, end);
  return { startKey: start, endKey: end, prevFromKey, prevToKey, length: 7 };
}

export function statsRange(state) {
  const today = todayKey();
  const mode = state.ui.statsMode || '7';
  let fromKey = addDays(today, -6);
  let toKey = today;
  if (mode === '30') fromKey = addDays(today, -29);
  if (mode === '90') fromKey = addDays(today, -89);
  if (mode === 'year') {
    fromKey = `${today.slice(0, 4)}-01-01`;
    toKey = today;
  }
  if (mode === 'custom') {
    fromKey = isValidDayKey(state.ui.statsFrom) ? state.ui.statsFrom : addDays(today, -6);
    toKey = isValidDayKey(state.ui.statsTo) ? state.ui.statsTo : today;
    if (fromKey > toKey) [fromKey, toKey] = [toKey, fromKey];
  }
  const length = Math.min(800, diffCalendarDays(fromKey, toKey) + 1);
  const { prevFromKey, prevToKey } = previousRange(fromKey, toKey);
  return {
    fromKey,
    toKey,
    prevFromKey,
    prevToKey,
    length,
    mode,
    label: mode === '7' ? '7 дней' : mode === '30' ? '30 дней' : mode === '90' ? '90 дней' : mode === 'year' ? 'Год' : 'Выбранный период'
  };
}

export function journalRange(mode = '30') {
  const today = todayKey();
  const value = String(mode);
  if (value === '7') return { fromKey: addDays(today, -6), toKey: today, label: '7 дней' };
  if (value === '90') return { fromKey: addDays(today, -89), toKey: today, label: '90 дней' };
  if (value === '365') return { fromKey: addDays(today, -364), toKey: today, label: 'Год' };
  return { fromKey: addDays(today, -29), toKey: today, label: '30 дней' };
}

export function monthRange(anchorKey) {
  const fromKey = monthStart(anchorKey);
  const toKey = monthEnd(anchorKey);
  return { fromKey, toKey };
}

export function insightsRange() {
  const today = todayKey();
  return {
    fromKey: addDays(today, -6),
    toKey: today,
    prevFromKey: addDays(today, -13),
    prevToKey: addDays(today, -7),
    length: 14
  };
}

export function planRange() {
  const today = todayKey();
  return { fromKey: startOfWeek(today), toKey: endOfWeek(today) };
}

export function buildLoadSpec(route, state) {
  if (route.name === 'day') {
    return {
      key: `day:${route.dateKey}`,
      fromKey: route.dateKey,
      toKey: route.dateKey,
      entries: true,
      schedule: true
    };
  }
  if (route.name === 'week') {
    const range = weekRange(route.dateKey);
    return {
      key: `week:${range.startKey}`,
      fromKey: range.prevFromKey,
      toKey: range.endKey,
      entries: true,
      schedule: false
    };
  }
  if (route.name === 'stats') {
    const range = statsRange(state);
    return {
      key: `stats:${range.fromKey}:${range.toKey}`,
      fromKey: range.prevFromKey,
      toKey: range.toKey,
      entries: true,
      schedule: false
    };
  }
  if (route.name === 'plan') {
    const range = planRange();
    return {
      key: `plan:${range.fromKey}`,
      fromKey: range.fromKey,
      toKey: range.toKey,
      entries: true,
      schedule: false,
      plan: true
    };
  }
  if (route.name === 'insights') {
    const range = insightsRange();
    return {
      key: 'insights:7',
      fromKey: range.prevFromKey,
      toKey: range.toKey,
      entries: true,
      schedule: false
    };
  }
  if (route.name === 'journal') {
    const range = journalRange(state.ui.journal.range);
    return {
      key: `journal:${range.label}`,
      fromKey: range.fromKey,
      toKey: range.toKey,
      entries: true,
      schedule: false
    };
  }
  if (route.name === 'schedule') {
    return {
      key: `schedule:${route.dateKey}`,
      entries: false,
      schedule: true
    };
  }
  return { key: route.name, entries: false, schedule: false };
}
