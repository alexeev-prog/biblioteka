import fs from 'node:fs/promises';
import path from 'node:path';

const queues = new Map();

export async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

function enqueue(file, task) {
  const previous = queues.get(file) || Promise.resolve();
  const next = previous.catch(() => {}).then(task);
  queues.set(file, next);
  next.finally(() => {
    if (queues.get(file) === next) queues.delete(file);
  }).catch(() => {});
  return next;
}

export async function writeFileAtomic(file, content, options = {}) {
  const { mode = 0o600 } = options;
  return enqueue(file, async () => {
    await ensureDir(path.dirname(file));
    const temp = path.join(
      path.dirname(file),
      `.${path.basename(file)}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 8)}`
    );
    await fs.writeFile(temp, content, { mode });
    try {
      await fs.rename(temp, file);
    } catch (error) {
      if (process.platform === 'win32' && ['EEXIST', 'EPERM', 'EACCES'].includes(error.code)) {
        await fs.rm(file, { force: true });
        await fs.rename(temp, file);
      } else {
        await fs.rm(temp, { force: true }).catch(() => {});
        throw error;
      }
    }
    return file;
  });
}

export async function writeJsonAtomic(file, value, options = {}) {
  const pretty = options.pretty === true;
  const text = pretty ? `${JSON.stringify(value, null, 2)}\n` : JSON.stringify(value);
  return writeFileAtomic(file, text, options);
}

export async function readJsonFile(file, fallback = null, options = {}) {
  const { maxBytes = 80 * 1024 * 1024 } = options;
  let stat;
  try {
    stat = await fs.stat(file);
  } catch (error) {
    if (error.code === 'ENOENT') return { data: fallback, missing: true, mtimeMs: 0 };
    throw error;
  }
  if (stat.size > maxBytes) throw new Error(`Файл ${path.basename(file)} слишком большой`);
  const text = await fs.readFile(file, 'utf8');
  try {
    return { data: JSON.parse(text), missing: false, mtimeMs: stat.mtimeMs };
  } catch (error) {
    const parseError = new Error(`Не удалось прочитать ${path.basename(file)}: ${error.message}`);
    parseError.code = 'PARSE_ERROR';
    parseError.cause = error;
    throw parseError;
  }
}

export async function quarantineFile(file, logger) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = `${file}.corrupt-${stamp}`;
  try {
    await fs.rename(file, target);
    if (logger) logger.warn(`Повреждённый файл сохранён как ${path.basename(target)}`);
    return target;
  } catch (error) {
    if (logger) logger.error('Не удалось сохранить повреждённый файл', error);
    return null;
  }
}

export async function listJsonFiles(dir) {
  try {
    const names = await fs.readdir(dir);
    return names.filter((name) => name.endsWith('.json') && !name.startsWith('.'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

export async function readDirSafe(dir) {
  try {
    return await fs.readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

export async function fileExists(file) {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

export async function removeFile(file) {
  await fs.rm(file, { force: true });
}

export async function flushWrites() {
  await Promise.allSettled([...queues.values()]);
}
