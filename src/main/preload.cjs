const { contextBridge, ipcRenderer } = require('electron');

const listeners = new Set();

ipcRenderer.on('app:event', (_event, payload) => {
  for (const listener of listeners) {
    try {
      listener(payload);
    } catch (error) {
      console.error('Biblioteka event listener failed', error);
    }
  }
});

function invoke(channel, payload) {
  return ipcRenderer.invoke(channel, payload);
}

contextBridge.exposeInMainWorld('biblioteka', {
  bootstrap: () => invoke('app:bootstrap'),
  ready: () => invoke('app:renderer-ready'),
  onEvent: (callback) => {
    if (typeof callback !== 'function') return () => {};
    listeners.add(callback);
    return () => listeners.delete(callback);
  },
  settings: {
    patch: (patch) => invoke('settings:patch', patch)
  },
  entries: {
    list: (range) => invoke('entries:list', range),
    add: (entry) => invoke('entries:add', entry),
    update: (payload) => invoke('entries:update', payload),
    remove: (payload) => invoke('entries:remove', payload),
    restore: (entry) => invoke('entries:restore', entry)
  },
  plan: {
    overview: (range) => invoke('plan:overview', range)
  },
  projects: {
    list: () => invoke('projects:list'),
    add: (project) => invoke('projects:add', project),
    update: (payload) => invoke('projects:update', payload),
    remove: (payload) => invoke('projects:remove', payload)
  },
  goals: {
    list: () => invoke('goals:list'),
    add: (goal) => invoke('goals:add', goal),
    update: (payload) => invoke('goals:update', payload),
    remove: (payload) => invoke('goals:remove', payload)
  },
  plans: {
    list: (range) => invoke('plans:list', range),
    add: (block) => invoke('plans:add', block),
    update: (payload) => invoke('plans:update', payload),
    remove: (payload) => invoke('plans:remove', payload)
  },
  schedule: {
    list: () => invoke('schedule:list'),
    add: (event) => invoke('schedule:add', event),
    update: (payload) => invoke('schedule:update', payload),
    remove: (payload) => invoke('schedule:remove', payload)
  },
  tracking: {
    status: () => invoke('tracking:status'),
    setEnabled: (enabled) => invoke('tracking:set-enabled', enabled),
    manualStart: (task) => invoke('tracking:manual-start', task),
    manualStop: () => invoke('tracking:manual-stop'),
    sampleNow: () => invoke('tracking:sample-now'),
    testWindow: (options) => invoke('tracking:test-window', options),
    currentWindow: () => invoke('tracking:current-window')
  },
  focus: {
    get: () => invoke('focus:get'),
    start: (options) => invoke('focus:start', options),
    stop: () => invoke('focus:stop')
  },
  export: {
    run: (options) => invoke('export:run', options),
    backup: () => invoke('export:backup'),
    importBackup: () => invoke('export:import-backup')
  },
  onboarding: {
    complete: (enabled) => invoke('app:complete-onboarding', Boolean(enabled))
  },
  integration: {
    status: () => invoke('integration:status'),
    setAutostart: (enabled) => invoke('integration:set-autostart', Boolean(enabled)),
    addDesktopEntry: () => invoke('integration:add-desktop-entry'),
    installExtension: () => invoke('integration:install-extension')
  },
  data: {
    openFolder: () => invoke('data:open-folder'),
    clearEntries: () => invoke('data:clear-entries'),
    backupNowAutomatic: () => invoke('data:backup-now-automatic')
  },
  updates: {
    check: () => invoke('update:check'),
    download: () => invoke('update:download'),
    install: () => invoke('update:install'),
    status: () => invoke('update:status')
  },
  window: {
    setZoom: (percent) => invoke('window:set-zoom', Number(percent)),
    minimize: () => invoke('window:minimize'),
    hide: () => invoke('window:hide'),
    close: () => invoke('window:close')
  },
  system: {
    reveal: (filePath) => invoke('system:reveal', filePath),
    openPath: (target) => invoke('system:open-path', target)
  },
  app: {
    quit: () => invoke('app:quit'),
    logError: (message) => invoke('app:log-error', String(message || '').slice(0, 4000))
  }
});
