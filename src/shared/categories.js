import { RE_ID } from './constants.js';

export const COLOR_KEYS = Object.freeze([
  'green', 'violet', 'blue', 'cyan', 'orange', 'rose', 'amber', 'teal', 'slate'
]);

export const CATEGORY_COLORS = Object.freeze({
  green: { hex: '#3fbf6e', label: 'Зелёный' },
  violet: { hex: '#a06cf0', label: 'Фиолетовый' },
  blue: { hex: '#4b8bf5', label: 'Синий' },
  cyan: { hex: '#12b8c9', label: 'Бирюзовый' },
  orange: { hex: '#f2a33c', label: 'Оранжевый' },
  rose: { hex: '#f2607f', label: 'Розовый' },
  amber: { hex: '#e0b022', label: 'Янтарный' },
  teal: { hex: '#2fbfa3', label: 'Изумрудный' },
  slate: { hex: '#7f8b9c', label: 'Серый' }
});

export const CATEGORY_KINDS = Object.freeze(['work', 'neutral', 'distraction']);
export const CATEGORY_KIND_LABELS = Object.freeze({
  work: 'Работа',
  neutral: 'Нейтрально',
  distraction: 'Отвлечение'
});

export const DEFAULT_CATEGORIES = Object.freeze([
  { id: 'documents', name: 'Документы', color: 'green', kind: 'work', builtin: true },
  { id: 'mail', name: 'Почта', color: 'violet', kind: 'work', builtin: true },
  { id: 'design', name: 'Дизайн', color: 'cyan', kind: 'work', builtin: true },
  { id: 'dev', name: 'Разработка', color: 'blue', kind: 'work', builtin: true },
  { id: 'meetings', name: 'Встречи', color: 'orange', kind: 'work', builtin: true },
  { id: 'other', name: 'Другое', color: 'slate', kind: 'neutral', builtin: true },
  { id: 'distraction', name: 'Отвлечения', color: 'rose', kind: 'distraction', builtin: true }
]);

export const DEFAULT_RULES = Object.freeze([
  {
    id: 'default-distraction',
    field: 'any',
    patterns: [
      'youtube', 'youtu.be', 'rutube', 'telegram', 'twitter', 'x.com', 'reddit',
      'tiktok', 'instagram', 'vk.com', 'vk.ru', 'netflix', 'twitch', 'discord',
      'steam', 'pikabu', '9gag', 'facebook', 'threads.net', 'kinopoisk', 'pinterest'
    ],
    categoryId: 'distraction',
    enabled: true,
    builtin: true
  },
  {
    id: 'default-meetings',
    field: 'any',
    patterns: [
      'zoom', 'meet.google', 'google meet', 'teams.microsoft', 'microsoft teams',
      'jitsi', 'webex', 'skype', 'whereby', 'созвон', 'конференция'
    ],
    categoryId: 'meetings',
    enabled: true,
    builtin: true
  },
  {
    id: 'default-dev',
    field: 'any',
    patterns: [
      'visual studio code', 'vs code', 'vscode', 'code - insiders', 'cursor', 'windsurf',
      'jetbrains', 'intellij', 'pycharm', 'webstorm', 'goland', 'clion',
      'rustrover', 'phpstorm', 'rubymine', 'datagrip', 'android studio', 'xcode',
      'neovim', 'nvim', 'vim', 'emacs', 'sublime text', 'atom', 'terminal',
      'konsole', 'gnome-terminal', 'alacritty', 'kitty', 'wezterm', 'iterm',
      'github', 'gitlab', 'bitbucket', 'stackoverflow', 'stack overflow',
      'localhost', 'devtools', 'postman', 'insomnia', 'docker', 'kubernetes',
      'gnome-terminal-server', 'code', 'vscodium', 'zed', 'ptyxis', 'ghostty',
      'com.mitchellh.ghostty', 'org.gnome.terminal', 'org.gnome.console',
      'foot', 'kitty', 'wezterm', 'org.wezfurlong.wezterm'
    ],
    categoryId: 'dev',
    enabled: true,
    builtin: true
  },
  {
    id: 'default-design',
    field: 'any',
    patterns: [
      'figma', 'penpot', 'inkscape', 'gimp', 'krita', 'photopea', 'canva',
      'photoshop', 'illustrator', 'after effects', 'blender', 'affinity photo',
      'affinity designer', 'sketch'
    ],
    categoryId: 'design',
    enabled: true,
    builtin: true
  },
  {
    id: 'default-documents',
    field: 'any',
    patterns: [
      'libreoffice', 'openoffice', 'onlyoffice', 'google docs', 'docs.google.com',
      'google sheets', 'google slides', 'notion', 'obsidian', 'logseq', 'evernote',
      'onenote', 'microsoft word', 'ms word', 'microsoft excel', 'microsoft powerpoint',
      'keynote', 'evince', 'okular', 'zathura', 'acrobat', 'pdf', 'документ',
      'org.gnome.evince', 'gnome-text-editor', 'org.gnome.texteditor', 'gedit',
      'org.gnome.nautilus', 'nautilus', 'dolphin', 'org.kde.dolphin', 'files'
    ],
    categoryId: 'documents',
    enabled: true,
    builtin: true
  },
  {
    id: 'default-mail',
    field: 'any',
    patterns: [
      'thunderbird', 'gmail', 'outlook', 'superhuman', 'spark mail', 'proton mail',
      'яндекс почта', 'почта', 'mail.ru', 'mail - '
    ],
    categoryId: 'mail',
    enabled: true,
    builtin: true
  }
]);

export function cloneDefaultCategories() {
  return DEFAULT_CATEGORIES.map((category) => ({ ...category }));
}

export function cloneDefaultRules() {
  return DEFAULT_RULES.map((rule) => ({ ...rule, patterns: [...rule.patterns] }));
}

export function categoryMap(categories) {
  const map = new Map();
  for (const category of categories || []) map.set(category.id, category);
  return map;
}

export function getCategory(categories, id) {
  return (categories || []).find((category) => category.id === id) || null;
}

export function categoryName(categories, id) {
  const category = getCategory(categories, id);
  return category ? category.name : 'Без категории';
}

export function categoryColor(categories, id) {
  const category = getCategory(categories, id);
  return category ? category.color : 'slate';
}

export function isDistraction(categories, id) {
  const category = getCategory(categories, id);
  return Boolean(category && category.kind === 'distraction');
}

export function sanitizeName(value, max = 40) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function sanitizePatterns(value) {
  const raw = Array.isArray(value) ? value : String(value ?? '').split(',');
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const pattern = String(item ?? '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 60);
    if (!pattern || seen.has(pattern)) continue;
    seen.add(pattern);
    out.push(pattern);
    if (out.length >= 20) break;
  }
  return out;
}

export function tryRegexPattern(pattern) {
  try {
    const source = String(pattern || '').trim().toLowerCase();
    if (!source) return null;
    if (/^[a-zа-яё0-9\s]+$/i.test(source)) return null;
    if (source.length > 60) return null;
    const re = new RegExp(source, 'i');
    if (re.source.includes('(') && !re.source.includes(')')) return null;
    return re;
  } catch {
    return null;
  }
}

export function patternMatches(pattern, target, mode = 'auto') {
  const haystack = String(target || '');
  if (mode === 'regex') {
    try {
      return new RegExp(pattern, 'i').test(haystack);
    } catch {
      return false;
    }
  }
  if (mode === 'substring') {
    return haystack.toLowerCase().includes(String(pattern || '').toLowerCase());
  }
  const regex = tryRegexPattern(pattern);
  try {
    if (regex) return regex.test(haystack);
    return haystack.toLowerCase().includes(String(pattern || '').toLowerCase());
  } catch {
    return false;
  }
}

export function validateCategories(input) {
  if (!Array.isArray(input)) throw new Error('Список категорий повреждён');
  const out = [];
  const ids = new Set();
  const names = new Set();
  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id || '').trim();
    if (!RE_ID.test(id) || ids.has(id)) continue;
    const name = sanitizeName(item.name);
    if (!name) continue;
    const nameKey = name.toLowerCase();
    if (names.has(nameKey)) continue;
    const color = COLOR_KEYS.includes(item.color) ? item.color : 'slate';
    const kind = CATEGORY_KINDS.includes(item.kind) ? item.kind : 'work';
    ids.add(id);
    names.add(nameKey);
    out.push({ id, name, color, kind, builtin: Boolean(item.builtin) });
  }
  if (!out.length) {
    return cloneDefaultCategories();
  }
  if (!ids.has('other')) {
    out.push(DEFAULT_CATEGORIES.find((category) => category.id === 'other'));
  }
  return out.slice(0, 24);
}

export function validateRules(input, categories) {
  if (!Array.isArray(input)) return cloneDefaultRules();
  const ids = new Set(categories.map((category) => category.id));
  const out = [];
  const seen = new Set();
  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id || '').trim();
    if (!RE_ID.test(id) || seen.has(id)) continue;
    const patterns = sanitizePatterns(item.patterns);
    if (!patterns.length) continue;
    const categoryId = ids.has(item.categoryId) ? item.categoryId : 'other';
    const field = ['any', 'title', 'app', 'class'].includes(item.field) ? item.field : 'any';
    seen.add(id);
    out.push({
      id,
      field,
      patterns,
      categoryId,
      enabled: item.enabled !== false,
      builtin: Boolean(item.builtin)
    });
    if (out.length >= 80) break;
  }
  return out;
}

export function matchesRule(rule, title, app, className = '') {
  if (!rule || rule.enabled === false) return false;
  const haystack = rule.field === 'title'
    ? String(title || '').toLowerCase()
    : rule.field === 'app'
      ? String(app || '').toLowerCase()
      : rule.field === 'class'
        ? String(className || '').toLowerCase()
        : `${title || ''} ${app || ''} ${className || ''}`.toLowerCase();
  const mode = rule.matchMode === 'regex' ? 'regex' : rule.matchMode === 'substring' ? 'substring' : 'auto';
  return rule.patterns.some((pattern) => patternMatches(pattern, haystack, mode));
}

export function inferCategory(categories, rules, { title = '', app = '', className = '' } = {}) {
  for (const rule of rules || []) {
    if (matchesRule(rule, title, app, className)) {
      if (categories.some((category) => category.id === rule.categoryId)) return rule.categoryId;
    }
  }
  return 'other';
}

export function makeCategoryId(name) {
  const base = String(name || 'category')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${base || 'cat'}-${suffix}`;
}

export function sortCategories(categories) {
  const order = new Map(DEFAULT_CATEGORIES.map((category, index) => [category.id, index]));
  return [...categories].sort((a, b) => {
    const ai = order.has(a.id) ? order.get(a.id) : 100;
    const bi = order.has(b.id) ? order.get(b.id) : 100;
    if (ai !== bi) return ai - bi;
    return a.name.localeCompare(b.name, 'ru');
  });
}
