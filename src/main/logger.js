import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ensureDir } from './fs-utils.js';

function formatArgs(args) {
  return args.map((value) => {
    if (value instanceof Error) return value.stack || value.message;
    if (typeof value === 'string') return value;
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }).join(' ');
}

export function createLogger(file) {
  let ready = false;
  let queue = Promise.resolve();
  let failed = false;

  const init = async () => {
    const dir = path.dirname(file);
    await ensureDir(dir);
    try {
      const stat = await fsp.stat(file);
      if (stat.size > 2 * 1024 * 1024) {
        await fsp.rename(file, `${file}.1`);
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    ready = true;
  };

  const write = (level, args) => {
    const line = `${new Date().toISOString()} [${level.toUpperCase()}] ${formatArgs(args)}\n`;
    const method = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
    method(`[biblioteka] ${formatArgs(args)}`);
    if (failed) return Promise.resolve();
    queue = queue.then(async () => {
      if (!ready) {
        try {
          await init();
        } catch {
          failed = true;
          return;
        }
      }
      try {
        await fsp.appendFile(file, line, { mode: 0o600 });
      } catch {
        failed = true;
      }
    }).catch(() => {});
    return queue;
  };

  return {
    file,
    info: (...args) => write('info', args),
    warn: (...args) => write('warn', args),
    error: (...args) => write('error', args),
    flush: () => queue,
    readSync: () => {
      try {
        return fs.readFileSync(file, 'utf8');
      } catch {
        return '';
      }
    }
  };
}
