import { spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { ensureDir } from './fs-utils.js';

function findGjs() {
  if (process.platform !== 'linux') return null;
  const names = ['gjs'];
  const pathValue = process.env.PATH || '';
  for (const dir of pathValue.split(path.delimiter)) {
    if (!dir) continue;
    for (const name of names) {
      const candidate = path.join(dir, name);
      try {
        const stat = statSync(candidate);
        if (stat.isFile()) return candidate;
      } catch {
        continue;
      }
    }
  }
  return null;
}

export class AtspiWatcher {
  constructor({ sourcePath, runtimePath, logger, onActive }) {
    this.sourcePath = sourcePath;
    this.runtimePath = runtimePath || path.join(os.tmpdir(), 'biblioteka-atspi-active-window.js');
    this.logger = logger;
    this.onActive = onActive || (() => {});
    this.child = null;
    this.readline = null;
    this.current = null;
    this.lastSignature = '';
    this.ready = false;
    this.starting = null;
    this.stderr = [];
    this._readyResolve = null;
    this._readyReject = null;
    this._readyTimer = null;
    this.stopping = false;
  }

  get running() {
    return Boolean(this.child && this.child.exitCode === null && !this.child.killed);
  }

  async start() {
    if (this.running && this.ready) return true;
    if (this.starting) return this.starting;
    this.starting = this._start().finally(() => {
      this.starting = null;
    });
    return this.starting;
  }

  async _start() {
    if (process.platform !== 'linux') throw new Error('AT-SPI доступен только в Linux');
    const gjs = findGjs();
    if (!gjs) throw new Error('gjs не найден. Установите пакет gjs.');
    await ensureDir(path.dirname(this.runtimePath));
    await fs.copyFile(this.sourcePath, this.runtimePath);
    await fs.chmod(this.runtimePath, 0o600);
    this.stopping = false;
    this.ready = false;
    this.stderr = [];
    const child = spawn(gjs, [this.runtimePath], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
      windowsHide: true
    });
    this.child = child;
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      const text = String(chunk);
      this.stderr.push(text);
      if (this.stderr.length > 12) this.stderr.shift();
    });
    const reader = readline.createInterface({ input: child.stdout });
    this.readline = reader;
    const ready = new Promise((resolve, reject) => {
      this._readyResolve = resolve;
      this._readyReject = reject;
    });
    const clearReady = () => {
      if (this._readyTimer) clearTimeout(this._readyTimer);
      this._readyTimer = null;
      this._readyResolve = null;
      this._readyReject = null;
    };
    this._readyTimer = setTimeout(() => {
      const reject = this._readyReject;
      clearReady();
      if (reject) reject(new Error('AT-SPI не ответил за 4 секунды'));
    }, 4000);

    reader.on('line', (line) => {
      let message = null;
      try {
        message = JSON.parse(line);
      } catch {
        return;
      }
      if (!message || typeof message !== 'object') return;
      if (message.type === 'ready') {
        this.ready = true;
        const resolve = this._readyResolve;
        clearReady();
        resolve?.();
        return;
      }
      if (message.type === 'active') {
        const app = String(message.app || '').slice(0, 120);
        const title = String(message.title || '').slice(0, 300);
        if (!app && !title) return;
        const signature = `${app}|${title}`;
        if (signature === this.lastSignature) return;
        this.lastSignature = signature;
        this.current = { app, title, at: Date.now() };
        try {
          this.onActive({ app, title });
        } catch (error) {
          this.logger?.warn('Ошибка обработчика AT-SPI', error);
        }
        return;
      }
      if (message.type === 'error') {
        this.logger?.warn('AT-SPI helper:', message.message);
        const reject = this._readyReject;
        if (reject) {
          clearReady();
          reject(new Error(message.message || 'Ошибка AT-SPI'));
        }
        return;
      }
      if (message.type === 'warning') {
        this.logger?.warn('AT-SPI helper:', message.message);
      }
    });

    child.once('error', (error) => {
      this.ready = false;
      const reject = this._readyReject;
      if (reject) {
        clearReady();
        reject(error);
      }
      this.logger?.warn('Не удалось запустить AT-SPI helper', error);
    });

    child.once('exit', (code, signal) => {
      const wasStopping = this.stopping;
      this.child = null;
      this.ready = false;
      this.current = null;
      this.lastSignature = '';
      this.readline?.close();
      this.readline = null;
      const reject = this._readyReject;
      if (reject) {
        clearReady();
        reject(new Error(`AT-SPI helper завершился (${code ?? signal ?? 'unknown'})`));
      }
      if (!wasStopping && code !== 0) {
        const details = this.stderr.join('').trim().slice(-1200);
        this.logger?.warn(`AT-SPI helper завершился с кодом ${code}`, details);
      }
    });

    try {
      await ready;
    } catch (error) {
      this.stop();
      throw error;
    }
    return true;
  }

  sample() {
    if (!this.current) return null;
    return { app: this.current.app, title: this.current.title };
  }

  stop() {
    this.stopping = true;
    this.ready = false;
    this.current = null;
    this.lastSignature = '';
    if (this._readyTimer) clearTimeout(this._readyTimer);
    this._readyTimer = null;
    const reject = this._readyReject;
    this._readyResolve = null;
    this._readyReject = null;
    if (reject) reject(new Error('AT-SPI watcher остановлен'));
    this.readline?.close();
    this.readline = null;
    const child = this.child;
    this.child = null;
    if (child && child.exitCode === null && !child.killed) {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
    }
  }

  dispose() {
    this.stop();
  }
}
