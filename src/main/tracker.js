import { MAX_TIMER_MS } from '../shared/constants.js';
import { endOfDayMs, toDayKey } from '../shared/date.js';
import { inferCategory } from '../shared/categories.js';
import { classifyActivity, enrichWindowActivity, isExcludedActivity, suggestCategory } from '../shared/activity.js';
import { sanitizeText, ValidationError } from '../shared/entry.js';

const APP_NAME_MAP = new Map(Object.entries({
  'firefox': 'Firefox',
  'visual studio code': 'VS Code',
  'visual studio code - insiders': 'VS Code',
  'code - oss': 'VS Code',
  'code-insiders': 'VS Code',
  'vscodium': 'VSCodium',
  'codium': 'VSCodium',
  'firefox-esr': 'Firefox',
  'librewolf': 'LibreWolf',
  'zen': 'Zen',
  'zen browser': 'Zen',
  'google-chrome-beta': 'Chrome',
  'google-chrome-unstable': 'Chrome',
  'brave': 'Brave',
  'yandex-browser': 'Яндекс Браузер',
  'telegramdesktop': 'Telegram',
  'vesktop': 'Vesktop',
  'ghostty': 'Ghostty',
  'com.mitchellh.ghostty': 'Ghostty',
  'ptyxis': 'Терминал',
  'org.gnome.ptyxis': 'Терминал',
  'org.gnome.console': 'Консоль',
  'org.gnome.texteditor': 'Текстовый редактор',
  'org.gnome.nautilus': 'Файлы',
  'gnome-text-editor': 'Текстовый редактор',
  'org.gnome.texteditor': 'Текстовый редактор',
  'gnome-calculator': 'Калькулятор',
  'org.gnome.calculator': 'Калькулятор',
  'gnome-clocks': 'Часы',
  'org.gnome.clocks': 'Часы',
  'org.gnome.console': 'Консоль',
  'org.gnome.terminal': 'Терминал',
  'ptyxis': 'Терминал',
  'org.gnome.ptyxis': 'Терминал',
  'navigator': 'Firefox',
  'google-chrome': 'Chrome',
  'google-chrome-stable': 'Chrome',
  'chromium': 'Chromium',
  'chromium-browser': 'Chromium',
  'brave-browser': 'Brave',
  'code': 'VS Code',
  'code - insiders': 'VS Code',
  'cursor': 'Cursor',
  'windsurf': 'Windsurf',
  'telegram-desktop': 'Telegram',
  'org.telegram.desktop': 'Telegram',
  'thunderbird': 'Thunderbird',
  'nautilus': 'Файлы',
  'org.gnome.nautilus': 'Файлы',
  'gnome-terminal-server': 'Терминал',
  'org.gnome.terminal': 'Терминал',
  'org.gnome.console': 'Консоль',
  'konsole': 'Konsole',
  'alacritty': 'Alacritty',
  'kitty': 'Kitty',
  'wezterm': 'WezTerm',
  'libreoffice-writer': 'LibreOffice Writer',
  'libreoffice-calc': 'LibreOffice Calc',
  'libreoffice-impress': 'LibreOffice Impress',
  'org.gnome.gedit': 'Текстовый редактор',
  'org.gnome.texteditor': 'Текстовый редактор',
  'evince': 'Просмотр документов',
  'org.gnome.evince': 'Просмотр документов',
  'org.gnome.settings': 'Настройки',
  'gnome-control-center': 'Настройки',
  'slack': 'Slack',
  'discord': 'Discord',
  'telegram': 'Telegram',
  'spotify': 'Spotify',
  'zoom': 'Zoom',
  'obsidian': 'Obsidian',
  'notion': 'Notion',
  'zed': 'Zed',
  'sublime text': 'Sublime Text',
  'sublime merge': 'Sublime Merge',
  'gitkraken': 'GitKraken',
  'sourcetree': 'Sourcetree',
  'docker desktop': 'Docker',
  'postman': 'Postman',
  'insomnia': 'Insomnia',
  'dbeaver': 'DBeaver',
  'android studio': 'Android Studio',
  'xcode': 'Xcode',
  'replit': 'Replit',
  'linear': 'Linear',
  'jira': 'Jira',
  'trello': 'Trello',
  'asana': 'Asana',
  'clickup': 'ClickUp',
  'miro': 'Miro',
  'loom': 'Loom',
  'canva': 'Canva',
  'bitrix24': 'Битрикс24',
  'amocrm': 'AmoCRM',
  'signal': 'Signal',
  'element': 'Element',
  'zulip': 'Zulip',
  'mattermost': 'Mattermost',
  'whatsapp': 'WhatsApp',
  'spotify': 'Spotify',
  'vlc': 'VLC',
  'obs': 'OBS Studio',
  'audacity': 'Audacity',
  'kdenlive': 'Kdenlive',
  'davinci resolve': 'DaVinci Resolve',
  '1password': '1Password',
  'bitwarden': 'Bitwarden',
  'winword': 'Microsoft Word',
  'excel': 'Microsoft Excel',
  'powerpnt': 'Microsoft PowerPoint',
  'msedge': 'Edge',
  'chrome': 'Chrome',
  'edge': 'Edge',
  'explorer': 'Проводник',
  'notepad': 'Блокнот',
  'safari': 'Safari',
  'finder': 'Finder',
  'notes': 'Заметки',
  'reminders': 'Напоминания',
  'calendar': 'Календарь',
  'mail': 'Почта',
  'messages': 'Сообщения',
  'pages': 'Pages',
  'numbers': 'Numbers',
  'keynote': 'Keynote',
  'iterm2': 'iTerm2',
  'org.gnome.snapshot': 'Камера',
  'org.gnome.maps': 'Карты',
  'org.gnome.weather': 'Погода',
  'org.gnome.chess': 'Шахматы',
  'gnome-sudoku': 'Судоку',
  'org.gnome.GameHub': 'GameHub',
  'org.gnome.Software': 'Программы',
  'gnome-software': 'Программы',
  'org.gnome.Sushi': 'Просмотр файлов',
  'org.gnome.Photos': 'Фотографии',
  'org.gnome.Loupe': 'Просмотр изображений',
  'loupe': 'Просмотр изображений',
  'org.gnome.clapper': 'Видеоплеер',
  'clapper': 'Видеоплеер',
  'io.github.celluloid_player.Celluloid': 'Celluloid',
  'org.gnome.Totem': 'Видеоплеер',
  'totem': 'Видеоплеер',
  'io.mpv.Mpv': 'MPV',
  'mpv': 'MPV',
  'org.videolan.vlc': 'VLC',
  'org.gnome.Rhythmbox': 'Rhythmbox',
  'rhythmbox': 'Rhythmbox',
  'org.gnome.Fractal': 'Fractal',
  'im.riot.web': 'Element',
  'desktop.quick.browser': 'Quick Browser',
  'org.mozilla.Thunderbird': 'Thunderbird',
  'org.gnome.Notes': 'Заметки',
  'org.gnome.Notes': 'Заметки',
  'org.gnome.clocks': 'Часы',
  'org.gnome.Calendar': 'Календарь',
  'org.gnome.Maps': 'Карты',
  'org.gnome.Calculator': 'Калькулятор',
  'org.gnome.settings': 'Настройки',
  'org.gnome.ControlCenter': 'Настройки',
  'org.kde.dolphin': 'Dolphin',
  'dolphin': 'Dolphin',
  'org.kde.kate': 'Kate',
  'kate': 'Kate',
  'org.kde.konsole': 'Konsole',
  'org.kde.okular': 'Okular',
  'okular': 'Okular',
  'org.kde.gwenview': 'Просмотр изображений',
  'org.kde.krita': 'Krita',
  'org.blender.Blender': 'Blender',
  'org.inkscape.Inkscape': 'Inkscape',
  'org.gimp.GIMP': 'GIMP',
  'org.freedesktop.Totem': 'Видеоплеер',
  'io.github.celluloid_player.Celluloid': 'Celluloid',
  'com.obsproject.Studio': 'OBS Studio',
  'org.audacityteam.Audacity': 'Audacity',
  'org.kde.kdenlive': 'Kdenlive',
  'org.jitsi.jitsi-meet': 'Jitsi Meet',
  'us.zoom.Zoom': 'Zoom',
  'com.slack.Slack': 'Slack',
  'com.discordapp.Discord': 'Discord',
  'org.telegram.desktop': 'Telegram',
  'com.github.wwmm.easyeffects': 'EasyEffects',
  'io.github.ungoogled_software.ungoogled_chromium': 'Chromium',
  'org.chromium.Chromium': 'Chromium',
  'com.google.Chrome': 'Chrome',
  'com.brave.Browser': 'Brave',
  'org.mozilla.firefox': 'Firefox',
  'org.gnome.Epiphany': 'Epiphany',
  'org.gnome.Web': 'Epiphany',
  'io.github.zen_browser.zen': 'Zen',
  'com.microsoft.Edge': 'Edge',
  'org.gnome.Nautilus': 'Файлы',
  'org.gnome.Calculator': 'Калькулятор',
  'org.gnome.Clocks': 'Часы',
  'org.gnome.Pomodoro': 'Помодоро',
  'org.gnome.World.Secrets': 'Пароли',
  'org.gnome.PasswordSafe': 'Пароли',
  'app.drey.Plausible': 'Plausible',
  'io.framagit.xyz.faelyx.tension': 'Tension',
  'dev.edfloreshz.Done': 'Задачи',
  'io.github.dvlv.boxbuddyrs': 'BoxBuddy',
  'com.github.tchx84.Flatseal': 'Flatseal',
  'com.mattjakeman.ExtensionManager': 'Менеджер расширений',
  'org.gnome.Extensions': 'Расширения',
  'org.gnome.Shell.Extensions': 'Расширения',
  'org.gnome.Shell': 'GNOME Shell',
  'gnome-shell': 'GNOME Shell',
  'org.gnome.Shell.Extensions': 'Расширения',
  'org.gnome.SystemMonitor': 'Системный монитор',
  'gnome-system-monitor': 'Системный монитор',
  'org.gnome.builder': 'GNOME Builder',
  'org.gnome.Devhelp': 'Devhelp',
  'org.gnome.design.Icons': 'Icon Library',
  'ca.desrt.dconf-editor': 'dconf Editor',
  'dconf-editor': 'dconf Editor',
  'org.gnome.GHex': 'Hex-редактор',
  'org.gnome.TextEditor': 'Текстовый редактор',
  'org.gnome.PhotoPrism': 'PhotoPrism',
  'com.github.finefindus.eyedropper': 'Eyedropper',
  'org.gnome.gitg': 'Gitg',
  'org.gnome.gitg': 'Gitg',
  'com.visualstudio.code': 'VS Code',
  'com.visualstudio.code.oss': 'VS Code',
  'dev.zed.Zed': 'Zed',
  'com.jetbrains.*': 'JetBrains',
  'com.jetbrains.intellij': 'IntelliJ IDEA',
  'com.jetbrains.pycharm': 'PyCharm',
  'com.jetbrains.webstorm': 'WebStorm',
  'com.jetbrains.goland': 'GoLand',
  'com.jetbrains.clion': 'CLion',
  'com.jetbrains.rustrover': 'RustRover',
  'com.jetbrains.phpstorm': 'PhpStorm',
  'com.jetbrains.rubymine': 'RubyMine',
  'com.jetbrains.datagrip': 'DataGrip',
  'com.google.AndroidStudio': 'Android Studio',
  'com.adobe.Photoshop': 'Photoshop',
  'com.adobe.Illustrator': 'Illustrator',
  'org.gnome.gitg': 'Gitg',
  'org.gnome.LogViewer': 'Журнал',
  'org.gnome.Tailscale': 'Tailscale',
  'org.gnome.DejaDup': 'Резервное копирование',
  'org.gnome.Shotwell': 'Фотографии',
  'org.gnome.design.Lorem': 'Lorem',
  'org.gnome.design.SymbolicPreview': 'Symbolic Preview',
  'org.gnome.design.Contrast': 'Contrast',
  'io.github.ungoogled_software.ungoogled_chromium': 'Chromium',
  'com.google.Chrome': 'Chrome',
  'org.mozilla.firefox': 'Firefox',
  'org.mozilla.firefoxdeveloperedition': 'Firefox Developer',
  'org.gnome.Epiphany': 'Epiphany',
  'io.github.zen_browser.zen': 'Zen',
  'app.zen_browser.zen': 'Zen',
  'io.github.zen_browser.zen': 'Zen',
  'org.gnome.World.Secrets': 'Пароли',
  'org.gnome.World.Selecta': 'Selecta',
  'dev.deedles.Indicator': 'Indicator',
  'org.gnome.World.Vaults': 'Vaults',
  'org.libreoffice.LibreOffice': 'LibreOffice',
  'org.onlyoffice.desktopeditors': 'OnlyOffice',
  'com.github.wwmm.easyeffects': 'EasyEffects',
  'com.github.wwmm.easyeffects': 'EasyEffects',
  'io.github.nicoco007.FlatpakCleaner': 'Flatpak Cleaner',
  'org.gnome.World.Weather': 'Погода',
  'org.gnome.World.Gtksourceview': 'GTK Source View',
  'org.gnome.World.Libraries': 'Libraries',
  'org.gnome.World.Music': 'Музыка',
  'org.gnome.Music': 'Музыка',
  'org.gnome.Boxes': 'Виртуальные машины',
  'org.gnome.Boxes': 'Виртуальные машины',
  'org.virt-manager.virt-manager': 'Virt-Manager',
  'org.gnome.Cheese': 'Камера',
  'org.gnome.Camera': 'Камера',
  'org.gnome.Recipes': 'Рецепты',
  'org.gnome.Calculator': 'Калькулятор',
  'org.gnome.Help': 'Справка',
  'org.gnome.Characters': 'Символы',
  'org.gnome.Console': 'Консоль',
  'org.gnome.Ptyxis': 'Терминал',
  'org.gnome.Terminal': 'Терминал',
  'org.gnome.Kingsoft.Office': 'WPS Office',
  'org.onlyoffice.desktopeditors': 'OnlyOffice'
}));

const HEURISTICS = [
  [/visual studio code|vscode|vscodium|^code$|code -/i, 'VS Code'],
  [/librewolf/i, 'LibreWolf'],
  [/zen browser|^zen$/i, 'Zen'],
  [/firefox/i, 'Firefox'],
  [/yandex|яндекс/i, 'Яндекс Браузер'],
  [/chrome|chromium/i, 'Chrome'],
  [/cursor/i, 'Cursor'],
  [/windsurf/i, 'Windsurf'],
  [/jetbrains|intellij|pycharm|webstorm|goland|clion|rustrover|phpstorm|rubymine|datagrip/i, 'JetBrains'],
  [/android studio/i, 'Android Studio'],
  [/telegram/i, 'Telegram'],
  [/thunderbird/i, 'Thunderbird'],
  [/nautilus/i, 'Файлы'],
  [/terminal|konsole|alacritty|kitty|wezterm|ghostty|ptyxis|foot|iterm/i, 'Терминал'],
  [/libreoffice/i, 'LibreOffice'],
  [/onlyoffice/i, 'OnlyOffice'],
  [/gimp/i, 'GIMP'],
  [/inkscape/i, 'Inkscape'],
  [/krita/i, 'Krita'],
  [/figma/i, 'Figma'],
  [/penpot/i, 'Penpot'],
  [/blender/i, 'Blender'],
  [/slack/i, 'Slack'],
  [/discord/i, 'Discord'],
  [/zoom/i, 'Zoom'],
  [/obsidian/i, 'Obsidian'],
  [/notion/i, 'Notion'],
  [/logseq/i, 'Logseq'],
  [/signal/i, 'Signal'],
  [/whatsapp/i, 'WhatsApp'],
  [/element|riot/i, 'Element'],
  [/mattermost/i, 'Mattermost'],
  [/zulip/i, 'Zulip'],
  [/spotify/i, 'Spotify'],
  [/vlc/i, 'VLC'],
  [/mpv/i, 'MPV'],
  [/obs studio|^obs$/i, 'OBS Studio'],
  [/audacity/i, 'Audacity'],
  [/kdenlive/i, 'Kdenlive'],
  [/davinci resolve/i, 'DaVinci Resolve'],
  [/dbeaver/i, 'DBeaver'],
  [/postman/i, 'Postman'],
  [/insomnia/i, 'Insomnia'],
  [/docker/i, 'Docker'],
  [/gitkraken/i, 'GitKraken'],
  [/sourcetree/i, 'Sourcetree'],
  [/github desktop/i, 'GitHub Desktop'],
  [/evince/i, 'Просмотр документов'],
  [/okular/i, 'Okular'],
  [/zathura/i, 'Zathura'],
  [/acrobat/i, 'Acrobat'],
  [/gedit|texteditor/i, 'Текстовый редактор'],
  [/kate/i, 'Kate'],
  [/dolphin|nautilus|files/i, 'Файлы'],
  [/epiphany|web/i, 'Epiphany'],
  [/flatseal/i, 'Flatseal'],
  [/system monitor/i, 'Системный монитор'],
  [/gitg/i, 'Gitg'],
  [/builder/i, 'GNOME Builder'],
  [/jitsi/i, 'Jitsi Meet'],
  [/webex/i, 'Webex'],
  [/yandex/i, 'Яндекс Браузер'],
  [/mailspring|protonmail|proton mail/i, 'Proton Mail'],
  [/gmail/i, 'Gmail'],
  [/outlook/i, 'Outlook'],
  [/calendar/i, 'Календарь']
];

export function prettifyAppName(raw) {
  const value = sanitizeText(raw, 80);
  if (!value) return '';
  const key = value.toLowerCase()
    .replace(/\.desktop$/, '')
    .replace(/\.(exe|app|appimage)$/, '')
    .replace(/-bin$/, '')
    .trim();
  if (APP_NAME_MAP.has(key)) return APP_NAME_MAP.get(key);
  for (const [pattern, name] of HEURISTICS) {
    if (pattern.test(key)) return name;
  }
  const cleaned = key
    .replace(/^org\.[^.]+\./, '')
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1, 40);
}

export function sampleToActivity(sample, { captureTitles = true, categories = [], rules = [], learnedCategory = null } = {}) {
  if (!sample || (!sample.app && !sample.title && !sample.className)) {
    return {
      app: null,
      title: 'Работа за компьютером',
      categoryId: 'other',
      signature: 'activity|generic'
    };
  }
  const app = prettifyAppName(sample.app || '');
  const rawTitle = sanitizeText(sample.title, 240);
  const rawClassName = sanitizeText(sample.className, 80).toLowerCase();
  const activity = enrichWindowActivity({
    title: captureTitles ? rawTitle : '',
    app: app || sample.app,
    className: rawClassName
  });
  const cleanTitle = activity.title === app ? '' : activity.title;
  const title = captureTitles && rawTitle ? cleanTitle : '';
  const inferredCategory = inferCategory(categories, rules, {
    title,
    app: `${sample.app || ''} ${app}`.trim(),
    className: rawClassName
  });
  const suggestedCategory = suggestCategory({ title, app: sample.app || app, categories });
  const learned = categories.some((category) => category.id === learnedCategory) ? learnedCategory : null;
  const categoryId = inferredCategory !== 'other'
    ? inferredCategory
    : (learned || suggestedCategory);
  const displayTitle = title || (app ? `Работа · ${app}` : 'Работа за компьютером');
  return {
    app: app || null,
    className: rawClassName || null,
    title: displayTitle,
    categoryId,
    kind: activity.kind,
    site: activity.site,
    signature: `${(app || '').toLowerCase()}|${title.toLowerCase()}|${activity.kind}`
  };
}

function sameActivity(current, desired) {
  if (!current) return false;
  return (current.app || '').toLowerCase() === (desired.app || '').toLowerCase()
    && current.categoryId === desired.categoryId;
}

export class Tracker {
  constructor({
    store,
    getSettings,
    getIdleSeconds,
    getWindow,
    getLearnedCategory,
    onStatus,
    onEntryCreated,
    onNotice,
    logger,
    now
  }) {
    this.store = store;
    this.getSettings = getSettings;
    this.getIdleSeconds = getIdleSeconds;
    this.getWindow = getWindow;
    this.getLearnedCategory = getLearnedCategory || (() => null);
    this.onStatus = onStatus || (() => {});
    this.onEntryCreated = onEntryCreated || (() => {});
    this.onNotice = onNotice || (() => {});
    this.logger = logger;
    this.now = now || (() => Date.now());
    this.current = null;
    this.currentSignature = '';
    this.candidate = null;
    this.manual = null;
    this.lastSampleAt = 0;
    this.lastPersistAt = 0;
    this.lastActivityAt = 0;
    this.reason = 'off';
    this.error = null;
    this.busy = false;
    this.sampleRequested = false;
    this.pendingTick = false;
    this.lastStatusKey = '';
    this.sessionStartedAt = this.now();
    this.providerInfo = null;
  }

  setProviderInfo(info) {
    this.providerInfo = info;
    this.emitStatus(true);
  }

  setSettings(settings) {
    const previous = this._settings;
    this._settings = settings;
    if (!previous) {
      this.reason = settings.tracking.enabled ? 'waiting' : 'off';
    } else if (!previous.tracking.enabled && settings.tracking.enabled) {
      this.lastSampleAt = 0;
      this.reason = 'waiting';
    }
    this.emitStatus(true);
  }

  get settings() {
    return this._settings || {
      tracking: { enabled: false, captureTitles: true, sampleSeconds: 20, idleMinutes: 5 },
      categories: [],
      rules: []
    };
  }

  status() {
    const enabled = Boolean(this.settings.tracking.enabled);
    const mode = this.manual
      ? 'manual'
      : this.current
        ? 'active'
        : !enabled
          ? 'off'
          : this.reason === 'idle'
            ? 'idle'
            : this.reason === 'excluded'
              ? 'excluded'
              : this.reason === 'error'
                ? 'error'
                : 'waiting';
    return {
      enabled,
      mode,
      reason: this.manual ? 'manual' : mode,
      currentEntryId: this.current?.id || null,
      currentTitle: this.current?.title || null,
      currentCategoryId: this.current?.categoryId || null,
      currentApp: this.current?.app || null,
      currentKind: this.current
        ? classifyActivity({
          title: this.current.title,
          app: this.current.app,
          categoryId: this.current.categoryId
        }).kind
        : null,
      currentStartedAt: this.current?.start || null,
      manual: this.manual ? {
        id: this.manual.id,
        title: this.manual.title,
        categoryId: this.manual.categoryId,
        startedAt: this.manual.start
      } : null,
      lastSampleAt: this.lastSampleAt,
      lastActivityAt: this.lastActivityAt,
      idleSeconds: this._lastIdleSeconds ?? null,
      idleMinutes: this.settings.tracking.idleMinutes,
      captureTitles: this.settings.tracking.captureTitles,
      provider: this.settings.tracking.provider,
      providerInfo: this.providerInfo,
      error: this.error,
      sessionStartedAt: this.sessionStartedAt
    };
  }

  emitStatus(force = false) {
    const status = this.status();
    const key = JSON.stringify({
      enabled: status.enabled,
      mode: status.mode,
      currentEntryId: status.currentEntryId,
      currentTitle: status.currentTitle,
      currentCategoryId: status.currentCategoryId,
      manualId: status.manual?.id,
      manualTitle: status.manual?.title,
      error: status.error,
      providerId: status.providerInfo?.id,
      providerAvailable: status.providerInfo?.available
    });
    if (!force && key === this.lastStatusKey) return;
    this.lastStatusKey = key;
    this.onStatus(status);
  }

  async setEnabled(enabled) {
    const now = this.now();
    if (!enabled) {
      await this._closeCurrent(now, true);
      this.reason = 'off';
      this.candidate = null;
    } else {
      this.lastSampleAt = 0;
      this.reason = this.manual ? 'manual' : 'waiting';
      this.error = null;
    }
    this.emitStatus(true);
  }

  async startManual(input) {
    const title = sanitizeText(input?.title, 160);
    if (!title) throw new ValidationError('Укажите, над чем вы работаете', 'title');
    const categories = this.settings.categories || [];
    const categoryId = categories.some((category) => category.id === input?.categoryId)
      ? input.categoryId
      : 'other';
    const now = this.now();
    if (this.manual) await this.stopManual();
    await this._closeCurrent(now, true);
    const start = now;
    const entry = await this.store.add({
      title,
      categoryId,
      start,
      end: start + 1000,
      source: 'manual'
    }, { now });
    this.manual = {
      id: entry.id,
      dayKey: entry.dayKey,
      title: entry.title,
      categoryId: entry.categoryId,
      start,
      lastPersistAt: now
    };
    this.reason = 'manual';
    this.lastSampleAt = now;
    this.emitStatus(true);
    return entry;
  }

  async stopManual() {
    if (!this.manual) return null;
    const now = this.now();
    const manual = this.manual;
    const end = Math.max(now, manual.start + 1000);
    this.manual = null;
    try {
      await this.store.update(manual.id, { end }, { dayKey: manual.dayKey, now });
    } catch (error) {
      this.logger?.error('Не удалось завершить ручную задачу', error);
    }
    this.reason = this.settings.tracking.enabled ? 'waiting' : 'off';
    this.lastSampleAt = 0;
    this.emitStatus(true);
    return { id: manual.id, end };
  }

  requestTick() {
    this.sampleRequested = true;
    if (this.busy) {
      this.pendingTick = true;
      return;
    }
    this.tick().catch(() => {});
  }

  async tick() {
    if (this.busy) {
      this.pendingTick = true;
      return;
    }
    this.busy = true;
    const forced = this.sampleRequested;
    this.sampleRequested = false;
    try {
      const now = this.now();
      if (this.manual) {
        await this._extendManual(now);
        return;
      }
      if (!this.settings.tracking.enabled) {
        if (this.current) await this._closeCurrent(now, true);
        this.reason = 'off';
        this.emitStatus();
        return;
      }
      let idleSeconds = 0;
      try {
        idleSeconds = Math.max(0, Number(this.getIdleSeconds()) || 0);
      } catch (error) {
        this.logger?.warn('Не удалось определить простой', error);
      }
      this._lastIdleSeconds = idleSeconds;
      const idleLimit = Math.max(1, this.settings.tracking.idleMinutes) * 60;
      if (idleSeconds >= idleLimit) {
        if (this.current) {
          const end = Math.max(this.current.start + 1000, Math.min(now, now - idleSeconds * 1000));
          await this._closeCurrent(end, true);
          this.reason = 'idle';
          this.emitStatus(true);
        } else if (this.reason !== 'idle') {
          this.reason = 'idle';
          this.emitStatus(true);
        }
        return;
      }
      if (this.reason === 'idle' || this.reason === 'error') {
        this.reason = 'waiting';
        this.lastSampleAt = 0;
        this.emitStatus(true);
      }
      const sampleMs = Math.max(5, Number(this.settings.tracking.sampleSeconds) || 20) * 1000;
      if (!forced && now - this.lastSampleAt < sampleMs) return;
      this.lastSampleAt = now;

      let sample = null;
      try {
        sample = await this.getWindow();
      } catch (error) {
        this.error = error?.message || 'Не удалось получить активное окно';
        this.logger?.warn('Провайдер окон вернул ошибку', error);
      }
      if (sample && !sample.app && !sample.title) sample = null;
      // Privacy: windows matching the user's exclusion list are never written.
      if (sample && isExcludedActivity(sample, this.settings.tracking.excludePatterns || [])) {
        await this._closeCurrent(now, true);
        if (this.reason !== 'excluded') {
          this.reason = 'excluded';
          this.emitStatus(true);
        }
        this.lastActivityAt = now;
        return;
      }
      if (this.reason === 'excluded') {
        this.reason = 'waiting';
        this.lastSampleAt = 0;
        this.emitStatus(true);
      }
      let learnedCategory = null;
      try {
        learnedCategory = sample ? this.getLearnedCategory(sample) : null;
      } catch (error) {
        this.logger?.warn('Не удалось получить выученную категорию', error);
      }
      const desired = sampleToActivity(sample, {
        captureTitles: this.settings.tracking.captureTitles,
        categories: this.settings.categories || [],
        rules: this.settings.rules || [],
        learnedCategory
      });

      if (this.current && toDayKey(now) !== toDayKey(this.current.start)) {
        const dayEnd = endOfDayMs(toDayKey(this.current.start));
        await this._closeCurrent(Math.max(this.current.start + 1000, dayEnd), true);
      }

      if (!this.current) {
        await this._createEntry(desired, now);
        this.lastActivityAt = now;
        this.reason = 'active';
        this.emitStatus(true);
        return;
      }

      if (!sample) {
        this.current.end = Math.max(this.current.end, now, this.current.start + 1000);
        await this._persistCurrent(now, false);
        this.lastActivityAt = now;
        this.reason = 'active';
        this.emitStatus();
        return;
      }

      if (sameActivity(this.current, desired)) {
        this.current.end = Math.max(this.current.end, now, this.current.start + 1000);
        if (desired.title && desired.title !== this.current.title) {
          if (!this.candidate || this.candidate.signature !== desired.signature) {
            this.candidate = { signature: desired.signature, title: desired.title, since: now };
          } else if (now - this.candidate.since >= 10_000) {
            this.current.title = desired.title;
            this.currentSignature = desired.signature;
            this.candidate = null;
            await this._persistCurrent(now, true);
          }
        } else {
          this.candidate = null;
        }
        await this._persistCurrent(now, false);
        this.lastActivityAt = now;
        this.reason = 'active';
        this.emitStatus();
        return;
      }

      await this._closeCurrent(now, true);
      await this._createEntry(desired, now);
      this.lastActivityAt = now;
      this.reason = 'active';
      this.emitStatus(true);
    } catch (error) {
      this.error = error?.message || 'Ошибка записи';
      this.reason = 'error';
      this.logger?.error('Ошибка трекера', error);
      this.emitStatus(true);
    } finally {
      this.busy = false;
      if (this.pendingTick) {
        this.pendingTick = false;
        setTimeout(() => this.requestTick(), 120);
      }
    }
  }

  async _createEntry(desired, now) {
    const entry = await this.store.add({
      title: desired.title,
      categoryId: desired.categoryId,
      app: desired.app,
      start: now,
      end: now + 1000,
      source: 'auto'
    }, { now });
    this.current = {
      id: entry.id,
      dayKey: entry.dayKey,
      title: entry.title,
      categoryId: entry.categoryId,
      app: entry.app,
      start: entry.start,
      end: entry.end
    };
    this.currentSignature = desired.signature;
    this.candidate = null;
    this.lastPersistAt = now;
    try {
      this.onEntryCreated(entry);
    } catch (error) {
      this.logger?.warn('Ошибка обработчика новой записи', error);
    }
    return entry;
  }

  async _persistCurrent(now, force) {
    if (!this.current) return;
    const interval = Math.max(15_000, (Number(this.settings.tracking.sampleSeconds) || 20) * 1000);
    if (!force && now - this.lastPersistAt < interval) return;
    const payload = {
      end: Math.max(this.current.end, this.current.start + 1000),
      title: this.current.title,
      categoryId: this.current.categoryId
    };
    try {
      const updated = await this.store.update(this.current.id, payload, {
        dayKey: this.current.dayKey,
        now
      });
      this.current.end = updated.end;
      this.current.dayKey = updated.dayKey;
      this.lastPersistAt = now;
      this.error = null;
    } catch (error) {
      this.logger?.warn('Не удалось сохранить текущую запись', error);
      this.current = null;
      this.error = 'Текущая запись была изменена или удалена';
      this.emitStatus(true);
    }
  }

  async _closeCurrent(endAt, persist) {
    if (!this.current) return;
    const current = this.current;
    this.current = null;
    this.candidate = null;
    this.currentSignature = '';
    const end = Math.max(current.start + 1000, Math.min(Number(endAt) || this.now(), this.now()));
    if (persist) {
      try {
        await this.store.update(current.id, { end }, { dayKey: current.dayKey, now: this.now() });
      } catch (error) {
        this.logger?.warn('Не удалось закрыть текущую запись', error);
      }
    }
  }

  async _extendManual(now) {
    const manual = this.manual;
    if (!manual) return;
    if (now - manual.start > MAX_TIMER_MS) {
      await this.stopManual();
      this.onNotice({ type: 'manual-limit', message: 'Задача шла больше 12 часов и была остановлена.' });
      return;
    }
    if (now - manual.lastPersistAt < 30_000) return;
    manual.lastPersistAt = now;
    try {
      await this.store.update(manual.id, { end: Math.max(now, manual.start + 1000) }, {
        dayKey: manual.dayKey,
        now
      });
    } catch (error) {
      this.logger?.warn('Не удалось продлить ручную задачу', error);
      this.manual = null;
      this.emitStatus(true);
    }
  }

  reset() {
    this.current = null;
    this.currentSignature = '';
    this.candidate = null;
    this.manual = null;
    this.reason = this.settings.tracking.enabled ? 'waiting' : 'off';
    this.lastSampleAt = 0;
    this.emitStatus(true);
  }

  releaseEntry(entryId) {
    let changed = false;
    if (this.current?.id === entryId) {
      this.current = null;
      this.currentSignature = '';
      this.candidate = null;
      changed = true;
    }
    if (this.manual?.id === entryId) {
      this.manual = null;
      changed = true;
    }
    if (changed) {
      this.reason = this.settings.tracking.enabled ? 'waiting' : 'off';
      this.lastSampleAt = 0;
      this.emitStatus(true);
    }
  }

  async handleResume() {
    if (this.current) {
      const now = this.now();
      await this._closeCurrent(now, true);
      this.reason = this.settings.tracking.enabled ? 'waiting' : 'off';
      this.emitStatus(true);
    }
    this.lastSampleAt = 0;
  }

  async shutdown() {
    const now = this.now();
    if (this.manual) {
      const manual = this.manual;
      this.manual = null;
      try {
        await this.store.update(manual.id, { end: Math.max(now, manual.start + 1000) }, {
          dayKey: manual.dayKey,
          now
        });
      } catch (error) {
        this.logger?.warn('Не удалось сохранить ручную задачу при выходе', error);
      }
    }
    await this._closeCurrent(now, true);
    this.reason = 'off';
    await this.store.flush();
  }
}
