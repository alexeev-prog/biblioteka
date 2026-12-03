import { isValidDayKey, todayKey } from '../../shared/date.js';

const ROUTES = new Set(['day', 'week', 'stats', 'schedule', 'journal', 'insights', 'plan', 'settings', 'focus']);

export function parseRoute(hash = window.location.hash) {
  const raw = String(hash || '').replace(/^#\/?/, '').replace(/\/+$/, '');
  const [name, param] = raw.split('/');
  const today = todayKey();
  if (!ROUTES.has(name)) return { name: 'day', dateKey: today };
  if (name === 'day' || name === 'week' || name === 'schedule') {
    return { name, dateKey: isValidDayKey(param) ? param : today };
  }
  return { name };
}

export function routeHash(route) {
  if (!route || !route.name) return `#/day/${todayKey()}`;
  if (route.name === 'day' || route.name === 'week' || route.name === 'schedule') {
    return `#/${route.name}/${route.dateKey || todayKey()}`;
  }
  return `#/${route.name}`;
}

export function routeSignature(route = parseRoute()) {
  return route.name === 'day' || route.name === 'week' || route.name === 'schedule'
    ? `${route.name}:${route.dateKey}`
    : route.name;
}

export function navigate(route, options = {}) {
  const hash = typeof route === 'string' ? route : routeHash(route);
  if (window.location.hash === hash) return;
  if (options.replace) {
    window.history.replaceState(null, '', hash);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = hash;
  }
}

export function ensureRoute() {
  if (!window.location.hash || window.location.hash === '#') {
    window.history.replaceState(null, '', `#/day/${todayKey()}`);
  }
  return parseRoute();
}

export function dayRoute(dateKey = todayKey()) {
  return { name: 'day', dateKey };
}

export function weekRoute(dateKey = todayKey()) {
  return { name: 'week', dateKey };
}

export function scheduleRoute(dateKey = todayKey()) {
  return { name: 'schedule', dateKey };
}
