import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
export const SRC_DIR = path.resolve(currentDir, '..');
export const MAIN_DIR = currentDir;
export const RENDERER_DIR = path.join(SRC_DIR, 'renderer');
export const SHARED_DIR = path.join(SRC_DIR, 'shared');
export const PROJECT_DIR = path.resolve(SRC_DIR, '..');
export const ASSETS_DIR = path.join(PROJECT_DIR, 'assets');
export const GNOME_EXTENSION_DIR = path.join(SRC_DIR, 'gnome-extension');

export function resolveDataDir(app) {
  if (process.env.BIBLIOTEKA_DATA_DIR) return path.resolve(process.env.BIBLIOTEKA_DATA_DIR);
  return path.join(app.getPath('appData'), 'biblioteka');
}

export function iconPath(size = 512) {
  return path.join(ASSETS_DIR, 'icons', `${size}x${size}.png`);
}
