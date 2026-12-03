import { esc } from '../dom.js';
import { ACCENTS, ACCENT_KEYS } from '../../../shared/theme.js';
import { icon } from '../icons.js';
import { mascot } from '../mascot.js';

export const ONBOARDING_SLIDES = [
  {
    title: 'Умеет работать локально',
    text: 'Записи, статистика и расписание хранятся только на этом компьютере. Включите запись, когда будете готовы — без аккаунтов и облака.',
    art: 'local'
  },
  {
    title: 'Поможет начать день',
    text: 'Вспомните, чем занимались вчера и на чём остановились. Историю можно просмотреть по дням, неделям и категориям.',
    art: 'yesterday'
  },
  {
    title: 'Показывает, на что отвлекаетесь',
    text: 'Считает время переключений и показывает, какие приложения и сайты забирали внимание. Помогает вернуться к главному.',
    art: 'distraction'
  },
  {
    title: 'Записывает вашу работу',
    text: 'Собирает ленту дня по окнам и приложениям, а статистика и отчёты складываются сами. Всё можно выгрузить в CSV, Markdown, HTML или PDF.',
    art: 'timeline'
  },
  {
    title: 'Планируйте, а не только записывайте',
    text: 'Проекты, цели и блоки времени помогают защитить важное. Сравнивайте план с фактом и смотрите, куда действительно уходит неделя.',
    art: 'plan'
  },
  {
    title: 'Всё под рукой',
    text: 'Ctrl+K открывает быстрые действия: новая запись, задача, фокус или переход в нужный раздел. Настройки и знакомство можно открыть в любой момент.',
    art: 'commands'
  }
];

function localArt(enabled, accent) {
  return `<div class="local-card">
      <div class="local-card__row">
        <span>Локальная обработка</span>
        <label class="toggle">
          <input type="checkbox" data-onboarding-toggle ${enabled ? 'checked' : ''}>
          <span class="switch"></span>
        </label>
      </div>
      <p class="local-card__caption">При локальной обработке записи и статистика не покидают компьютер.</p>
      <div class="accent-picker accent-picker--onboarding" role="group" aria-label="Акцентный цвет">
        ${ACCENT_KEYS.map((key) => `<button type="button" class="accent-swatch ${accent === key ? 'is-active' : ''}" data-action="onboarding-accent" data-value="${key}" title="${ACCENTS[key].label}" aria-label="${ACCENTS[key].label}" aria-pressed="${accent === key}"><span style="--swatch:${ACCENTS[key].hex}"></span></button>`).join('')}
      </div>
    </div>
    <div class="local-card__mascot">${mascot({ size: 184, mood: 'happy' })}</div>`;
}

function yesterdayArt() {
  return `<div class="demo-card">
      <div class="demo-card__label"><span class="dot"></span>Пример</div>
      <div class="demo-yesterday">
        <div style="font-size:12px;font-weight:600;margin-bottom:2px">Что было вчера?</div>
        <div class="demo-yesterday__row"><span class="dot"></span><span>Собрал ноябрьский отчёт и отправил PDF команде</span></div>
        <div class="demo-yesterday__row"><span class="dot"></span><span>Сверил подписки с выпиской</span></div>
        <div class="demo-yesterday__row"><span class="dot"></span><span>Исправил кодировку заголовков в CSV</span></div>
      </div>
      <div class="demo-today"><strong>Сегодня:</strong> подготовить повестку к встрече по бюджету и приложить отчёт.</div>
    </div>
    ${mascot({ size: 150, mood: 'calm' })}`;
}

function distractionArt() {
  return `<div class="demo-card demo-distraction">
      <div class="demo-card__label"><span class="dot"></span>Пример</div>
      <div class="demo-distraction__title">${icon('bell', { size: 13 })} Отвлечения за день</div>
      <div class="demo-distraction__meta">2 отвлечения: Chrome и Telegram</div>
      <div class="demo-stat-row">
        <div><span>Записано</span><strong>5 <em>ч</em> 56 <em>мин</em></strong></div>
        <div class="is-danger"><span>Отвлечения</span><strong>22 <em>мин</em></strong></div>
      </div>
      <div class="demo-progress"><span></span></div>
      <div class="demo-distraction__list">
        <div class="demo-distraction__item"><span class="dot c-orange"></span><span>Прочитал новости в трамвае</span><span>12 мин</span></div>
        <div class="demo-distraction__item"><span class="dot c-blue"></span><span>Пролистал каналы в Telegram</span><span>10 мин</span></div>
      </div>
    </div>
    ${mascot({ size: 142, mood: 'sleepy' })}`;
}

function timelineArt() {
  return `<div class="demo-timeline">
      <div class="demo-timeline__title">${icon('calendar-days', { size: 12 })} Записи за утро</div>
      <div class="demo-timeline__row"><span>09:00</span><div class="demo-timeline__block c-violet">Разобрал утреннюю почту<small>09:00–09:50 · Mail</small></div></div>
      <div class="demo-timeline__row"><span>10:00</span><div class="demo-timeline__block c-green">Сверил подписки с выпиской<small>10:00–10:50 · Numbers</small></div></div>
      <div class="demo-timeline__row"><span>11:00</span><div class="demo-timeline__block c-blue">Исправил кодировку в CSV<small>11:00–11:50 · VS Code</small></div></div>
      <div class="demo-timeline__row"><span>12:00</span><div class="demo-timeline__block c-cyan">Обновил макет отчёта<small>12:00–12:50 · Figma</small></div></div>
    </div>
    ${mascot({ size: 128, mood: 'focus' })}`;
}

function planArt() {
  return `<div class="demo-card demo-plan">
      <div class="demo-card__label"><span class="dot"></span>План недели</div>
      <div class="demo-plan__project"><span class="dot c-violet"></span><strong>Релиз 3.0</strong><span>6 ч / 10 ч</span></div>
      <div class="demo-plan__bar"><i style="width:60%"></i></div>
      <div class="demo-plan__row"><span>Пн</span><span>Проектирование</span><small>10:00–11:30</small></div>
      <div class="demo-plan__row"><span>Ср</span><span>Сборка и проверка</span><small>14:00–16:00</small></div>
      <div class="demo-plan__goal"><span>Цель недели</span><strong>10 часов фокуса</strong><span>60%</span></div>
    </div>
    ${mascot({ size: 142, mood: 'focus' })}`;
}

function commandsArt() {
  return `<div class="demo-card demo-commands">
      <div class="demo-card__label"><span class="dot"></span>Быстрые действия</div>
      <div class="demo-command"><span>${icon('plus', { size: 13 })}Новая запись</span><kbd>Ctrl N</kbd></div>
      <div class="demo-command"><span>${icon('play', { size: 13 })}Начать задачу</span><kbd>Ctrl K</kbd></div>
      <div class="demo-command"><span>${icon('calendar', { size: 13 })}Открыть расписание</span><kbd>Ctrl 4</kbd></div>
      <div class="demo-command"><span>${icon('target', { size: 13 })}Режим фокуса</span><kbd>Ctrl Shift F</kbd></div>
    </div>
    ${mascot({ size: 140, mood: 'happy' })}`;
}

function artFor(kind, enabled, accent) {
  if (kind === 'yesterday') return yesterdayArt();
  if (kind === 'distraction') return distractionArt();
  if (kind === 'timeline') return timelineArt();
  if (kind === 'plan') return planArt();
  if (kind === 'commands') return commandsArt();
  return localArt(enabled, accent);
}

export function renderOnboarding(state) {
  const slideIndex = Math.min(ONBOARDING_SLIDES.length - 1, Math.max(0, Number(state.ui.onboardingSlide) || 0));
  const slide = ONBOARDING_SLIDES[slideIndex];
  const enabled = Boolean(state.ui.onboardingEnabled);
  const accent = state.settings?.ui?.accent || 'green';
  const step = String(slideIndex + 1).padStart(2, '0');
  const total = String(ONBOARDING_SLIDES.length).padStart(2, '0');
  return `<div class="onboarding" data-view="onboarding">
    <div class="onboarding__top">
      <div class="onboarding__brand">
        <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
          <rect width="32" height="32" rx="9" fill="#15181b"></rect>
          <path d="M10 7h12v18l-6-4.4L10 25Z" fill="#8de24d"></path>
        </svg>
        biblioteka
      </div>
      <button type="button" class="btn btn-ghost btn-sm" data-action="onboarding-skip">Пропустить</button>
    </div>
    <div class="onboarding__progress" aria-hidden="true"><span style="width:${((slideIndex + 1) / ONBOARDING_SLIDES.length) * 100}%"></span></div>
    <div class="onboarding__layout">
      <div class="onboarding__art">
        <div class="onboarding__art-stack">${artFor(slide.art, enabled, accent)}</div>
      </div>
      <div class="onboarding__copy">
        <div class="onboarding__step">Знакомство · ${step} / ${total}</div>
        <h1 class="onboarding__title">${esc(slide.title)}</h1>
        <p class="onboarding__text">${esc(slide.text)}</p>
        ${slideIndex === 0 ? `<p class="onboarding__toggle-caption">Переключатель можно изменить позже в настройках.</p>` : ''}
        <div class="onboarding__actions">
          ${slideIndex > 0 ? `<button type="button" class="btn btn-ghost" data-action="onboarding-prev">${icon('arrow-left', { size: 16 })}Назад</button>` : ''}
          <button type="button" class="btn btn-primary" data-action="onboarding-next" data-onboarding-next>
            ${slideIndex === ONBOARDING_SLIDES.length - 1 ? 'Начать работу' : 'Далее'}
            ${icon('chevron-right', { size: 16 })}
          </button>
        </div>
        <div class="onboarding__dots" role="tablist" aria-label="Шаги знакомства">
          ${ONBOARDING_SLIDES.map((item, index) => `
            <button type="button" class="onboarding__dot ${index === slideIndex ? 'is-active' : ''}" data-action="onboarding-slide" data-slide="${index}" aria-label="Шаг ${index + 1}: ${esc(item.title)}" aria-current="${index === slideIndex ? 'step' : 'false'}"></button>
          `).join('')}
        </div>
        <p class="onboarding__hint">${icon('shield', { size: 13 })} Данные не покидают компьютер</p>
      </div>
    </div>
  </div>`;
}
