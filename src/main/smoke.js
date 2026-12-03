import fs from 'node:fs/promises';
import path from 'node:path';
import { toDayKey } from '../shared/date.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function runSmoke({ win, outDir, logger, onboarding = false, focusService = null }) {
  await fs.mkdir(outDir, { recursive: true });
  win.setContentSize(1440, 1000);
  win.center();
  const zoomArg = process.argv.find((arg) => arg.startsWith('--smoke-zoom='));
  const zoom = zoomArg ? Number(zoomArg.slice('--smoke-zoom='.length)) : NaN;
  if (Number.isFinite(zoom) && zoom >= 0.5 && zoom <= 2) win.webContents.setZoomFactor(zoom);
  await wait(500);

  async function waitFor(selector, timeout = 9000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const found = await win.webContents.executeJavaScript(
        `Boolean(document.querySelector(${JSON.stringify(selector)}))`
      ).catch(() => false);
      if (found) return true;
      await wait(120);
    }
    throw new Error(`Smoke: не дождались ${selector}`);
  }

  async function shot(name) {
    await wait(350);
    const image = await win.webContents.capturePage();
    const file = path.join(outDir, `${name}.png`);
    await fs.writeFile(file, image.toPNG());
    logger?.info(`Smoke: ${file}`);
  }

  async function go(hash) {
    await win.webContents.executeJavaScript(`location.hash = ${JSON.stringify(hash)}`);
    await wait(600);
  }

  if (onboarding) {
    await waitFor('.onboarding');
    for (let index = 1; index <= 6; index += 1) {
      await shot(`onboarding-${index}`);
      if (index < 6) {
        await win.webContents.executeJavaScript(
          `document.querySelector('[data-onboarding-next]')?.click()`
        );
        await wait(260);
      }
    }
    return;
  }

  await waitFor('.app-shell');
  const today = toDayKey();
  const steps = [
    ['01-day', `#/day/${today}`, '.timeline, .day-layout'],
    ['02-week', `#/week/${today}`, '.week-view'],
    ['03-stats', '#/stats', '.stats-view'],
    ['04-insights', '#/insights', '.insights-view'],
    ['05-plan', '#/plan', '.plan-view'],
    ['06-schedule', `#/schedule/${today}`, '.schedule-view'],
    ['07-journal', '#/journal', '.journal-view'],
    ['08-settings', '#/settings', '.settings-view']
  ];
  for (const [name, hash, selector] of steps) {
    await go(hash);
    await waitFor(selector);
    await shot(name);
  }
  if (focusService) {
    try {
      const active = focusService.get();
      if (!active.active) {
        focusService.start({ minutes: 45, title: 'Отчёт за ноябрь', categoryId: 'documents' });
      }
    } catch {
      // Focus may already be running.
    }
    await go('#/focus');
    await waitFor('.focus-view');
    await shot('09-focus');
    try {
      focusService.stop({ completed: false });
    } catch {
      // ignore
    }
  }

  await go(`#/day/${today}`);
  await win.webContents.executeJavaScript(
    `document.querySelector('[data-action="new-entry"]')?.click()`
  );
  await waitFor('.modal-layer.is-open .modal');
  await shot('10-entry-dialog');
  await win.webContents.executeJavaScript(
    `document.querySelector('[data-modal-close]')?.click()`
  );
  await wait(300);

  await go(`#/schedule/${today}`);
  await win.webContents.executeJavaScript(
    `document.querySelector('[data-action="new-event"]')?.click()`
  );
  await waitFor('.modal-layer.is-open .modal');
  await shot('11-event-dialog');
  await win.webContents.executeJavaScript(
    `document.querySelector('[data-modal-close]')?.click()`
  );
  await wait(300);

  await go('#/stats');
  await win.webContents.executeJavaScript(
    `document.querySelector('[data-action="export-open"]')?.click()`
  );
  await waitFor('.modal-layer.is-open .modal');
  await shot('12-export-dialog');
}
