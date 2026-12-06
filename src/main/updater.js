import electronUpdater from 'electron-updater';
const autoUpdater = electronUpdater.autoUpdater;

const enabled = !process.env.BIBLIOTEKA_DISABLE_UPDATES
  && !process.argv.some((arg) => arg.startsWith('--smoke='))
  && (process.env.NODE_ENV !== 'test');

export class UpdateService {
  constructor({ app, logger, now = Date.now } = {}) {
    this.app = app;
    this.logger = logger;
    this.now = now;
    this.state = {
      checking: false,
      available: null,
      downloading: false,
      downloaded: false,
      error: null,
      status: ''
    };
    this.broadcast = null;
    this.checkingPromise = null;
    this.configured = false;
  }

  setBroadcast(fn) {
    this.broadcast = fn;
  }

  _emit(patch) {
    this.state = { ...this.state, ...patch };
    this.broadcast?.({ type: 'update', ...this.state });
  }

  configure() {
    if (!enabled || this.configured) return;
    this.configured = true;
    autoUpdater.logger = this.logger || undefined;
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('checking-for-update', () => {
      this._emit({ checking: true, error: null, status: 'Проверяем новую версию…' });
    });
    autoUpdater.on('update-available', (info) => {
      this._emit({
        checking: false,
        available: { version: info.version, current: this.app.getVersion() },
        status: `Доступна версия ${info.version}`
      });
    });
    autoUpdater.on('update-not-available', () => {
      this._emit({ checking: false, available: null, status: 'Установлена последняя версия.' });
    });
    autoUpdater.on('error', (error) => {
      this._emit({
        checking: false,
        downloading: false,
        error: error?.message || 'Ошибка проверки обновления',
        status: 'Не удалось проверить обновления. Проверьте соединение.'
      });
    });
    autoUpdater.on('download-progress', (progress) => {
      const percent = Math.round(progress.percent || 0);
      this._emit({ downloading: true, status: `Скачиваем обновление… ${percent}%` });
    });
    autoUpdater.on('update-downloaded', (info) => {
      this._emit({
        downloading: false,
        downloaded: true,
        available: { version: info.version, current: this.app.getVersion() },
        installPending: true,
        status: `Обновление ${info.version} загружено. Перезапустите приложение, чтобы установить.`
      });
    });
  }

  async check() {
    if (!enabled) {
      this._emit({ status: 'Автообновление недоступно в режиме разработки или smoke-теста.' });
      return this.state;
    }
    this.configure();
    if (this.state.checking || this.checkingPromise) return this.state;
    this.checkingPromise = autoUpdater.checkForUpdates().catch((error) => {
      this.logger?.warn('Ошибка проверки обновлений', error);
      this._emit({ checking: false, error: error?.message || 'Не удалось проверить обновления', status: 'Не удалось проверить обновления.' });
      return null;
    }).finally(() => {
      this.checkingPromise = null;
    });
    await this.checkingPromise;
    return this.state;
  }

  async download() {
    if (!enabled || !this.state.available) return;
    this.configure();
    this._emit({ downloading: true, error: null, status: 'Скачиваем обновление…' });
    try {
      await autoUpdater.downloadUpdate();
    } catch (error) {
      this.logger?.warn('Не удалось скачать обновление', error);
      this._emit({ downloading: false, error: error?.message || 'Ошибка загрузки', status: 'Не удалось скачать обновление.' });
    }
  }

  async install() {
    if (!enabled || !this.state.downloaded) return;
    this.configure();
    autoUpdater.quitAndInstall(false, true);
  }

  get() {
    return { ...this.state };
  }
}