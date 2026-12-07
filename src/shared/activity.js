import { cleanWindowTitle, sanitizeText } from './entry.js';

export const ACTIVITY_META = Object.freeze({
  meeting: { label: 'Встреча', icon: 'calendar' },
  code: { label: 'Код', icon: 'code' },
  terminal: { label: 'Терминал', icon: 'terminal' },
  mail: { label: 'Почта', icon: 'mail' },
  write: { label: 'Текст', icon: 'file-text' },
  read: { label: 'Чтение', icon: 'book' },
  plan: { label: 'Планирование', icon: 'list' },
  study: { label: 'Учёба', icon: 'book' },
  music: { label: 'Музыка', icon: 'play' },
  design: { label: 'Дизайн', icon: 'sparkles' },
  video: { label: 'Видео', icon: 'play' },
  chat: { label: 'Чат', icon: 'message' },
  browse: { label: 'Веб', icon: 'search' },
  work: { label: 'Работа', icon: 'activity' }
});

const BROWSER_RE = /firefox|chrome|chromium|brave|edge|safari|zen|librewolf|opera|vivaldi|yandex/i;
const SEPARATOR_RE = /\s+(?:[—–-]|·|\|)\s+/;

const SITE_RULES = [
  { site: 'Google Meet', kind: 'meeting', pattern: /(google\s*meet|meet\.google)/i },
  { site: 'Microsoft Teams', kind: 'meeting', pattern: /(microsoft\s*teams|teams\.microsoft|ms\s*teams)/i },
  { site: 'Zoom', kind: 'meeting', pattern: /\bzoom\b/i },
  { site: 'YouTube', kind: 'video', pattern: /(youtube|youtu\.be)/i },
  { site: 'RuTube', kind: 'video', pattern: /rutube/i },
  { site: 'Twitch', kind: 'video', pattern: /twitch/i },
  { site: 'Netflix', kind: 'video', pattern: /netflix/i },
  { site: 'Кинопоиск', kind: 'video', pattern: /kinopoisk|кинопоиск/i },
  { site: 'GitHub', kind: 'code', pattern: /github/i },
  { site: 'GitLab', kind: 'code', pattern: /gitlab/i },
  { site: 'Bitbucket', kind: 'code', pattern: /bitbucket/i },
  { site: 'Stack Overflow', kind: 'code', pattern: /(stack\s*overflow|stackoverflow)/i },
  { site: 'Gmail', kind: 'mail', pattern: /\bgmail\b/i },
  { site: 'Яндекс Почта', kind: 'mail', pattern: /(яндекс\s*почта|mail\.yandex)/i },
  { site: 'Outlook', kind: 'mail', pattern: /\boutlook\b/i },
  { site: 'Proton Mail', kind: 'mail', pattern: /proton\s*mail/i },
  { site: 'Mail.ru', kind: 'mail', pattern: /mail\.ru/i },
  { site: 'Telegram', kind: 'chat', pattern: /telegram/i },
  { site: 'Slack', kind: 'chat', pattern: /\bslack\b/i },
  { site: 'Discord', kind: 'chat', pattern: /discord/i },
  { site: 'WhatsApp', kind: 'chat', pattern: /whatsapp/i },
  { site: 'Figma', kind: 'design', pattern: /figma/i },
  { site: 'Notion', kind: 'write', pattern: /notion/i },
  { site: 'Obsidian', kind: 'write', pattern: /obsidian/i },
  { site: 'Confluence', kind: 'write', pattern: /confluence/i },
  { site: 'Google Docs', kind: 'write', pattern: /(google\s*docs|docs\.google)/i },
  { site: 'Google Sheets', kind: 'write', pattern: /(google\s*sheets|sheets\.google)/i },
  { site: 'Jira', kind: 'plan', pattern: /\bjira\b/i },
  { site: 'Linear', kind: 'plan', pattern: /\blinear\b/i },
  { site: 'Trello', kind: 'plan', pattern: /trello/i },
  { site: 'Miro', kind: 'plan', pattern: /\bmiro\b/i },
  { site: 'Google Calendar', kind: 'plan', pattern: /(google\s*calendar|calendar\.google)/i },
  { site: 'Habr', kind: 'study', pattern: /habr/i },
  { site: 'Stepik', kind: 'study', pattern: /stepik/i },
  { site: 'Coursera', kind: 'study', pattern: /coursera/i },
  { site: 'LeetCode', kind: 'code', pattern: /leetcode/i },
  { site: 'Codeforces', kind: 'code', pattern: /codeforces/i },
  { site: 'ChatGPT', kind: 'write', pattern: /chatgpt|openai/i },
  { site: 'Claude', kind: 'write', pattern: /\bclaude\b/i },
  { site: 'Perplexity', kind: 'study', pattern: /perplexity/i },
  { site: 'Spotify', kind: 'music', pattern: /spotify/i },
  { site: 'Яндекс Музыка', kind: 'music', pattern: /(яндекс\s*музыка|music\.yandex)/i },
  { site: 'SoundCloud', kind: 'music', pattern: /soundcloud/i },
  { site: 'VK Музыка', kind: 'music', pattern: /(vk\.com\/audio|музыка\s*vk|vk\s*музыка)/i },
  { site: 'Дзен', kind: 'read', pattern: /дзен|dzen\.ru/i },
  { site: 'VC.ru', kind: 'read', pattern: /vc\.ru/i },
  { site: 'Wikipedia', kind: 'study', pattern: /wikipedia|википедия/i },
  { site: 'MDN', kind: 'study', pattern: /developer\.mozilla|mdn/i },
  { site: 'Canva', kind: 'design', pattern: /canva/i },
  { site: 'Penpot', kind: 'design', pattern: /penpot/i },
  { site: 'Framer', kind: 'design', pattern: /framer/i },
  { site: 'Dribbble', kind: 'design', pattern: /dribbble/i },
  { site: 'Behance', kind: 'design', pattern: /behance/i },
  { site: 'ArtStation', kind: 'design', pattern: /artstation/i },
  { site: 'ВКонтакте', kind: 'chat', pattern: /(^|\s)(vk\.(com|ru)|вконтакте)/i },
  { site: 'Одноклассники', kind: 'chat', pattern: /(ok\.ru|одноклассники)/i },
  { site: 'X (Twitter)', kind: 'chat', pattern: /(^|\s)(twitter|x)\.com(\/|\s|$)/i },
  { site: 'Reddit', kind: 'read', pattern: /reddit/i },
  { site: 'Instagram', kind: 'chat', pattern: /instagram/i },
  { site: 'TikTok', kind: 'video', pattern: /tiktok/i },
  { site: 'Pinterest', kind: 'design', pattern: /pinterest/i },
  { site: 'Ozon', kind: 'read', pattern: /ozon\.ru/i },
  { site: 'Wildberries', kind: 'read', pattern: /wildberries/i },
  { site: 'Avito', kind: 'read', pattern: /avito/i },
  { site: 'Госуслуги', kind: 'read', pattern: /gosuslugi|госуслуги/i }
];

const APP_KIND_RULES = [
  { pattern: /(visual studio code|vs code|vscode|vscodium|cursor|windsurf|zed|sublime|jetbrains|intellij|pycharm|webstorm|goland|clion|rustrover|phpstorm|rubymine|datagrip|android studio|xcode|neovim|nvim|emacs|builder|gitg|kate|dbeaver|postman|insomnia|docker|github desktop|gitkraken|sourcetree)/i, kind: 'code' },
  { pattern: /(terminal|konsole|alacritty|kitty|wezterm|ghostty|ptyxis|iterm|foot|console)/i, kind: 'terminal' },
  { pattern: /(thunderbird|outlook|mail|mailspring|proton|gmail|evolution|geary)/i, kind: 'mail' },
  { pattern: /(figma|penpot|inkscape|gimp|krita|photoshop|illustrator|blender|affinity|canva|miro|framer|dribbble|behance|artstation|kdenlive|da Vinci)/i, kind: 'design' },
  { pattern: /(zoom|meet|teams|webex|jitsi|skype|whereby)/i, kind: 'meeting' },
  { pattern: /(telegram|slack|discord|whatsapp|vesktop|signal|element|zulip|mattermost|riot)/i, kind: 'chat' },
  { pattern: /(jira|linear|trello|asana|clickup|miro|calendar|notion|obsidian|logseq|evernote|todoist)/i, kind: 'plan' },
  { pattern: /(libreoffice|openoffice|onlyoffice|word|writer|notion|obsidian|logseq|evernote|onenote|docs|acrobat|evince|okular|zathura|gedit|texteditor|gedit)/i, kind: 'write' },
  { pattern: /(spotify|soundcloud|music|vlc|mpv|rhythmbox|clapper|celluloid|yandex music)/i, kind: 'music' },
  { pattern: /(youtube|twitch|netflix|rutube|kinopoisk|clickhouse|vlc|mpv|celluloid|clapper)/i, kind: 'video' },
  { pattern: /(obs studio|observed|audacity|kdenlive|davinci)/i, kind: 'design' },
  { pattern: BROWSER_RE, kind: 'browse' }
];

const TITLE_KIND_RULES = [
  { pattern: /(google\s*meet|microsoft\s*teams|\bzoom\b|webex|jitsi|созвон|встреч|конференц)/i, kind: 'meeting' },
  { pattern: /(pull request|merge request|stack trace|debug|refactor|github|gitlab|localhost|\.js\b|\.ts\b|\.tsx\b|\.py\b|\.rs\b|\.go\b|\.kt\b|\.swift\b|\.java\b)/i, kind: 'code' },
  { pattern: /(gmail|яндекс\s*почта|outlook|proton\s*mail|входящ|inbox|письм)/i, kind: 'mail' },
  { pattern: /(figma|макет|дизайн|прототип|dribbble|behance)/i, kind: 'design' },
  { pattern: /(youtube|rutube|twitch|netflix|кино|видео|фильм|сериал|кинопоиск)/i, kind: 'video' },
  { pattern: /(telegram|slack|discord|whatsapp|чат|сообщени)/i, kind: 'chat' },
  { pattern: /(pdf|книга|статья|читаю|чтение|документация|википедия|wikipedia|habr|mdn)/i, kind: 'read' },
  { pattern: /(отчёт|отчет|заметк|документ|текст|пишу|написал|стать|эссе|конспект)/i, kind: 'write' },
  { pattern: /(spotify|яндекс\s*музыка|музыка|playlist|плейлист)/i, kind: 'music' }
];

function titleParts(title) {
  return String(title || '')
    .split(SEPARATOR_RE)
    .map((part) => part.trim())
    .filter(Boolean);
}

const GENERIC_TITLES = /^(new tab|новая вкладка|untitled|без названия|start page|start|home|google search|поиск|search|новая вкладка\s*\d*)$/i;

function findSite(title) {
  const text = String(title || '');
  return SITE_RULES.find((rule) => rule.pattern.test(text)) || null;
}

function cleanGenericTitle(title) {
  const value = String(title || '')
    .replace(/\s+[-–—]\s+(?:google search|поиск|search|start page|новая вкладка)\s*$/i, '')
    .trim();
  return GENERIC_TITLES.test(value) ? '' : value;
}

function cleanSiteTitle(cleanTitle, siteRule) {
  if (!siteRule) return cleanTitle;
  const parts = titleParts(cleanTitle);
  if (!parts.length) return siteRule.site;
  const page = parts.find((part) => {
    if (siteRule.pattern.test(part)) return false;
    const normalized = part.toLowerCase();
    if (normalized === siteRule.site.toLowerCase()) return false;
    if (/^[\w.+-]+@[\w.-]+$/.test(part)) return false;
    return true;
  });
  if (!page) return siteRule.site;
  const label = siteRule.site;
  return sanitizeText(page.toLowerCase() === label.toLowerCase() ? label : `${label} · ${page}`, 160);
}

function kindForApp(app) {
  const value = String(app || '');
  return APP_KIND_RULES.find((rule) => rule.pattern.test(value))?.kind || null;
}

function kindForTitle(title) {
  const value = String(title || '');
  return TITLE_KIND_RULES.find((rule) => rule.pattern.test(value))?.kind || null;
}

function categoryKind(categoryId) {
  if (categoryId === 'meetings') return 'meeting';
  if (categoryId === 'mail') return 'mail';
  if (categoryId === 'dev') return 'code';
  if (categoryId === 'design') return 'design';
  if (categoryId === 'documents') return 'write';
  return null;
}

export function activityMeta(kind) {
  return ACTIVITY_META[kind] || ACTIVITY_META.work;
}

const EXCLUDE_LIMIT = 60;

export function normalizeExcludePatterns(input) {
  const raw = Array.isArray(input) ? input : typeof input === 'string' ? [input] : [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    for (const chunk of String(item || '').split(/[\n,]+/)) {
      const value = chunk.trim().toLowerCase().slice(0, 80);
      if (!value || seen.has(value)) continue;
      seen.add(value);
      out.push(value);
      if (out.length >= EXCLUDE_LIMIT) return out;
    }
  }
  return out;
}

export function isExcludedActivity({ title = '', app = '', className = '' } = {}, patterns = []) {
  const list = normalizeExcludePatterns(patterns);
  if (!list.length) return false;
  const haystack = `${title || ''} ${app || ''} ${className || ''}`.toLowerCase();
  return list.some((pattern) => haystack.includes(pattern));
}

export function enrichWindowActivity({ title = '', app = '', className = '' } = {}) {
  const rawTitle = sanitizeText(title, 240);
  const appName = sanitizeText(app, 80);
  const cleaned = cleanGenericTitle(cleanWindowTitle(rawTitle, appName));
  const site = findSite(`${cleaned} ${appName} ${className}`);
  const appKind = kindForApp(appName);
  const titleKind = kindForTitle(cleaned);
  const kind = site?.kind || titleKind || appKind || (BROWSER_RE.test(appName) ? 'browse' : 'work');
  const displayTitle = site
    ? cleanSiteTitle(cleaned, site)
    : (cleaned || appName || 'Работа за компьютером');
  return {
    title: displayTitle,
    rawTitle,
    site: site?.site || null,
    kind,
    label: activityMeta(kind).label,
    confidence: site ? 0.95 : titleKind ? 0.8 : appKind ? 0.7 : 0.4
  };
}

const KIND_CATEGORY = {
  meeting: 'meetings',
  code: 'dev',
  terminal: 'dev',
  mail: 'mail',
  design: 'design',
  write: 'documents',
  read: 'documents',
  plan: 'documents',
  study: 'documents',
  music: 'distraction',
  video: 'distraction',
  chat: 'distraction'
};

const CATEGORY_TITLE_RULES = [
  [/gmail|inbox|входящ|письм|яндекс\s*почт|outlook/i, 'mail'],
  [/pull request|merge request|commit|github|gitlab|stack\s*overflow|localhost|debug|ошибк|код|терминал/i, 'dev'],
  [/макет|figma|дизайн|прототип/i, 'design'],
  [/созвон|встреч|конференц|meeting|zoom/i, 'meetings'],
  [/youtube|rutube|twitch|netflix|кино|видео|фильм|сериал/i, 'distraction'],
  [/документ|отчёт|отчет|таблиц|pdf|стат[ьяи]|книг|notion|obsidian|confluence/i, 'documents']
];

export function suggestCategory({ title = '', app = '', categories = [] } = {}) {
  const enriched = enrichWindowActivity({ title, app });
  const ids = new Set((categories || []).map((category) => category.id));
  if (!ids.size) return 'other';
  const byKind = KIND_CATEGORY[enriched.kind];
  if (byKind && ids.has(byKind)) return byKind;
  const text = `${title} ${app}`;
  for (const [pattern, category] of CATEGORY_TITLE_RULES) {
    if (pattern.test(text) && ids.has(category)) return category;
  }
  return 'other';
}

export function classifyActivity({ title = '', app = '', categoryId = '' } = {}) {
  const enriched = enrichWindowActivity({ title, app });
  let kind = enriched.kind;
  if (kind === 'work' || kind === 'browse') {
    kind = categoryKind(categoryId) || kind;
  }
  return {
    kind,
    label: activityMeta(kind).label,
    icon: activityMeta(kind).icon,
    site: enriched.site,
    confidence: enriched.confidence
  };
}
