import { addDays, todayKey } from '../../shared/date.js';

const today = todayKey();

export const state = {
  booted: false,
  settings: null,
  theme: 'light',
  themeSource: 'system',
  tracking: null,
  focus: { active: false, lastCompleted: null },
  provider: null,
  integration: null,
  projects: [],
  app: null,
  paths: null,
  warnings: [],
  shortcutRegistered: false,
  canBackground: false,
  update: null,
  route: { name: 'day', dateKey: today },
  revision: 0,
  data: {
    entries: [],
    entriesFromKey: null,
    entriesToKey: null,
    loading: false,
    error: null,
    loadedKey: null,
    schedule: [],
    scheduleLoaded: false,
    plan: { projects: [], goals: [], plans: [], loaded: false }
  },
  ui: {
    onboarding: false,
    onboardingSlide: 0,
    onboardingEnabled: true,
    statsMode: '7',
    statsFrom: addDays(today, -6),
    statsTo: today,
    dayCategoryId: 'all',
    journal: {
      query: '',
      categoryId: 'all',
      source: 'all',
      projectId: 'all',
      range: '30',
      limit: 120
    },
    loadToken: 0,
    saving: false
  }
};

export const listeners = new Set();

export function emit() {
  for (const listener of listeners) {
    try {
      listener(state);
    } catch (error) {
      console.error('Biblioteka render listener failed', error);
    }
  }
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function categories() {
  return state.settings?.categories || [];
}

export function rules() {
  return state.settings?.rules || [];
}

export function setTracking(tracking) {
  state.tracking = tracking;
  if (tracking?.providerInfo) state.provider = tracking.providerInfo;
}

export function setProjects(projects) {
  state.projects = Array.isArray(projects) ? projects : [];
}

export function setSchedule(schedule) {
  state.data.schedule = Array.isArray(schedule) ? schedule : [];
  state.data.scheduleLoaded = true;
}
