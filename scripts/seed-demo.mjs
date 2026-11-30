import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { addDays, toDayKey, startOfDayMs, todayKey } from '../src/shared/date.js';
import { cloneDefaultCategories, cloneDefaultRules } from '../src/shared/categories.js';

const outIndex = process.argv.indexOf('--out');
const target = outIndex !== -1 ? process.argv[outIndex + 1] : (process.env.BIBLIOTEKA_DEMO_DIR || '/tmp/biblioteka-demo');
await fs.rm(target, { recursive: true, force: true });
await fs.mkdir(path.join(target, 'days'), { recursive: true });
const now = Date.now();
const today = todayKey();
const uuid = () => crypto.randomUUID();

const settings = {
  version: 1,
  theme: 'system',
  createdAt: now - 30 * 86_400_000,
  onboarding: { done: true },
  tracking: { enabled: false, captureTitles: true, sampleSeconds: 20, idleMinutes: 5, provider: 'auto' },
  notifications: { enabled: false, reminders: false, focus: false },
  startup: { autostart: false, closeToTray: false, shortcut: 'CommandOrControl+Shift+B', shortcutEnabled: false, trayHintShown: true },
  window: { width: 1440, height: 980, maximized: false },
  focus: { defaultMinutes: 45 },
  export: { format: 'report-md', scope: 'week' },
  categories: cloneDefaultCategories(),
  rules: cloneDefaultRules()
};
await fs.writeFile(path.join(target, 'settings.json'), `${JSON.stringify(settings, null, 2)}\n`);

const structure = [
  { hour: 9, minute: 0, duration: 50, title: 'Разобрал утреннюю почту', categoryId: 'mail', app: 'Thunderbird', source: 'auto', note: '' },
  { hour: 10, minute: 0, duration: 50, title: 'Сверил подписки с выпиской', categoryId: 'documents', app: 'LibreOffice Calc', source: 'auto', note: 'Проверить списания за квартал.' },
  { hour: 11, minute: 0, duration: 50, title: 'Исправил кодировку заголовков в CSV', categoryId: 'dev', app: 'VS Code', source: 'auto', note: '' },
  { hour: 12, minute: 0, duration: 50, title: 'Обновил макет отчёта', categoryId: 'design', app: 'Figma', source: 'auto', note: '' },
  { hour: 13, minute: 30, duration: 54, title: 'Собрал отчёт за ноябрь', categoryId: 'documents', app: 'LibreOffice Writer', source: 'auto', note: 'Экспортировать PDF и отправить команде.' },
  { hour: 15, minute: 0, duration: 22, title: 'Пролистал каналы в Telegram', categoryId: 'distraction', app: 'Telegram', source: 'auto', note: '' },
  { hour: 15, minute: 35, duration: 45, title: 'Разобрал задачу по выгрузке', categoryId: 'dev', app: 'VS Code', source: 'manual', note: '' },
  { hour: 16, minute: 30, duration: 35, title: 'Созвон по бюджету', categoryId: 'meetings', app: 'Zoom', source: 'manual', note: 'Обсудили повестку на декабрь.' }
];

const variants = [
  ['Ответил на письма клиентов', 'mail', 'Thunderbird'],
  ['Сравнил цифры в таблице', 'documents', 'LibreOffice Calc'],
  ['Доделал компонент карточки', 'dev', 'VS Code'],
  ['Поправил сетку на макете', 'design', 'Figma'],
  ['Прочитал заметки к релизу', 'documents', 'Obsidian'],
  ['Заглянул в ленту', 'distraction', 'Firefox'],
  ['Обновил документацию API', 'dev', 'VS Code'],
  ['Созвон с командой', 'meetings', 'Google Meet']
];

let dayKey = today;
const allDays = [];
for (let offset = 0; offset < 10; offset += 1) {
  const key = addDays(today, -offset);
  const entries = [];
  const dayStart = startOfDayMs(key);
  structure.forEach((item, index) => {
    const variant = variants[(offset + index) % variants.length];
    const title = offset === 0 ? item.title : variant[0];
    const categoryId = offset === 0 ? item.categoryId : variant[1];
    const app = offset === 0 ? item.app : variant[2];
    const start = dayStart + (item.hour + (offset % 2 ? 0 : 0)) * 3_600_000 + item.minute * 60_000 + (offset % 2 ? 7 * 60_000 : 0);
    let duration = item.duration * 60_000;
    if (offset === 0) duration = item.duration * 60_000;
    const end = Math.min(start + duration, now - 60_000);
    if (start >= now || end - start < 60_000) return;
    if (offset > 0 && index === 5 && offset % 3 === 0) return;
    entries.push({
      id: uuid(),
      title,
      categoryId,
      start,
      end,
      source: offset === 0 ? item.source : (index === 6 ? 'manual' : 'auto'),
      app,
      note: offset === 0 ? item.note : '',
      createdAt: start,
      updatedAt: end
    });
  });
  entries.sort((a, b) => a.start - b.start);
  allDays.push({ key, entries });
  await fs.writeFile(path.join(target, 'days', `${key}.json`), JSON.stringify({
    version: 1,
    key,
    entries,
    updatedAt: now
  }));
}

const dayStart = startOfDayMs(today);
const events = [
  {
    id: uuid(),
    title: 'Дизайн-ревью отчёта',
    note: 'Показать обновлённый макет и собрать правки.',
    categoryId: 'design',
    startDate: today,
    startTime: '10:00',
    durationMin: 45,
    reminderMin: 10,
    recurrence: { freq: 'none', interval: 1, weekdays: [], until: null },
    createdAt: now,
    updatedAt: now
  },
  {
    id: uuid(),
    title: 'Планирование недели',
    note: 'Разобрать задачи и зафиксировать приоритеты.',
    categoryId: 'meetings',
    startDate: today,
    startTime: '15:00',
    durationMin: 60,
    reminderMin: 15,
    recurrence: { freq: 'weekly', interval: 1, weekdays: [1], until: addDays(today, 60) },
    createdAt: now,
    updatedAt: now
  },
  {
    id: uuid(),
    title: 'Подготовить повестку к встрече по бюджету',
    note: 'Приложить ноябрьский отчёт.',
    categoryId: 'documents',
    startDate: addDays(today, 1),
    startTime: '09:30',
    durationMin: 45,
    reminderMin: 10,
    recurrence: { freq: 'none', interval: 1, weekdays: [], until: null },
    createdAt: now,
    updatedAt: now
  },
  {
    id: uuid(),
    title: 'Проверить подписки',
    note: '',
    categoryId: 'documents',
    startDate: addDays(today, 2),
    startTime: '11:00',
    durationMin: 30,
    reminderMin: 5,
    recurrence: { freq: 'monthly', interval: 1, weekdays: [], until: addDays(today, 120) },
    createdAt: now,
    updatedAt: now
  },
  {
    id: uuid(),
    title: 'Сфокусированная работа над релизом',
    note: 'Без встреч и уведомлений.',
    categoryId: 'dev',
    startDate: addDays(today, 3),
    startTime: '10:00',
    durationMin: 120,
    reminderMin: 15,
    recurrence: { freq: 'none', interval: 1, weekdays: [], until: null },
    createdAt: now,
    updatedAt: now
  }
];
await fs.writeFile(path.join(target, 'schedule.json'), `${JSON.stringify({ version: 1, events, updatedAt: now }, null, 2)}\n`);
await fs.writeFile(path.join(target, 'reminders-fired.json'), JSON.stringify({ version: 1, fired: {} }));
console.log(`Demo data written to ${target} (${allDays.reduce((sum, day) => sum + day.entries.length, 0)} entries)`);
