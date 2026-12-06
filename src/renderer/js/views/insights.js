import {
  WEEKDAYS_LONG,
  WEEKDAYS_SHORT,
  endOfDayMs,
  formatDayShort,
  startOfDayMs,
  todayKey
} from '../../../shared/date.js';
import { computeSummary } from '../../../shared/stats.js';
import { formatCount, formatDuration, formatPercent, formatRelativeDelta } from '../../../shared/format.js';
import { categoryClass, esc, pageHead } from '../dom.js';
import { icon } from '../icons.js';
import { mascot } from '../mascot.js';
import { insightsRange } from '../ranges.js';

function deltaText(current, previous, lowerIsBetter = false) {
  const delta = formatRelativeDelta(current, previous);
  if (delta.direction === 'none') return '<div class="kpi__delta">нет данных для сравнения</div>';
  if (delta.direction === 'flat') return '<div class="kpi__delta">как на прошлой неделе</div>';
  const good = lowerIsBetter ? delta.direction === 'down' : delta.direction === 'up';
  return `<div class="kpi__delta ${good ? 'is-up' : 'is-down'}">${esc(delta.label)} к прошлой неделе</div>`;
}

function pulseCells(summary) {
  const values = summary.byWeekdayHour.flat();
  const max = Math.max(1, ...values);
  const rows = WEEKDAYS_SHORT.map((day, weekday) => {
    const cells = Array.from({ length: 24 }, (_, hour) => {
      const ms = summary.byWeekdayHour[weekday]?.[hour] || 0;
      const level = ms ? Math.min(4, Math.ceil((ms / max) * 4)) : 0;
      return `<span class="pulse-cell level-${level}" title="${esc(`${WEEKDAYS_LONG[weekday]}, ${String(hour).padStart(2, '0')}:00 · ${formatDuration(ms)}`)}"></span>`;
    }).join('');
    return `<span class="pulse-day">${day}</span>${cells}`;
  }).join('');
  const hours = Array.from({ length: 24 }, (_, hour) => (
    `<span class="pulse-hour">${[0, 6, 12, 18, 23].includes(hour) ? String(hour).padStart(2, '0') : ''}</span>`
  )).join('');
  return `<div class="pulse" aria-label="Пульс активности по дням и часам">
    <div class="pulse-row pulse-row--head"><span></span>${hours}</div>
    <div class="pulse-grid">${rows}</div>
    <div class="pulse-legend"><span>меньше</span><i class="level-1"></i><i class="level-2"></i><i class="level-3"></i><i class="level-4"></i><span>больше</span></div>
  </div>`;
}

function categoryBars(summary) {
  if (!summary.byCategory.length) return '<p class="muted small">Пока нет данных.</p>';
  return `<div class="insight-category-list">${summary.byCategory.slice(0, 5).map((item) => `
    <div class="insight-category">
      <div class="insight-category__line">
        <span><span class="dot ${categoryClass(item.color)}"></span>${esc(item.name)}</span>
        <strong>${formatDuration(item.ms)}</strong>
      </div>
      <div class="insight-category__bar"><span class="${categoryClass(item.color)}" style="width:${Math.max(3, (item.ms / Math.max(1, summary.totalMs)) * 100)}%"></span></div>
    </div>`).join('')}</div>`;
}

function suggestions(summary) {
  const out = [];
  if (!summary.totalMs) {
    out.push('Добавьте несколько записей или включите автоматическую запись — ритм начнёт собираться сам.');
  } else {
    if (summary.distractions.ms > summary.totalMs * 0.12) {
      out.push(`Отвлечения занимают ${formatPercent(summary.distractions.ms, summary.totalMs)}. Попробуйте один блок без переключений и сравните результат.`);
    }
    if (summary.focus.ms < 25 * 60_000) {
      out.push('Попробуйте один 25-минутный блок фокуса: он даст опору для остальной недели.');
    }
    if (summary.activeDays < 4) {
      out.push('Неделя ещё собирается. Три-четыре короткие записи в день покажут более честный ритм.');
    }
    if (summary.peakHour >= 9 && summary.peakHour <= 12) {
      out.push('Ваш пик приходится на утро. Ставьте самую важную задачу до обеда и защищайте это время.');
    } else if (summary.peakHour >= 18) {
      out.push('Вы продуктивнее ближе к вечеру. Не планируйте сложное на утро без короткого разогрева.');
    }
    if (!out.length) out.push('Ритм выглядит ровным. Продолжайте записывать — через пару недель появятся более точные наблюдения.');
  }
  return out.map((text) => `<div class="insight-note">${icon('sparkles', { size: 14 })}<span>${esc(text)}</span></div>`).join('');
}

export function renderInsights(state) {
  const categories = state.settings?.categories || [];
  const now = Date.now();
  const range = insightsRange();
  const summary = computeSummary(state.data.entries || [], {
    categories,
    now,
    fromMs: startOfDayMs(range.fromKey),
    toMs: endOfDayMs(range.toKey)
  });
  const previous = computeSummary(state.data.entries || [], {
    categories,
    now,
    fromMs: startOfDayMs(range.prevFromKey),
    toMs: endOfDayMs(range.prevToKey)
  });
  const peakEntry = summary.byHour
    .map((ms, hour) => ({ ms, hour }))
    .filter((item) => item.ms > 0)
    .sort((a, b) => b.ms - a.ms)[0] || null;
  const top = summary.byCategory[0] || null;
  const dayMap = new Map(summary.byDay.map((day) => [day.key, day]));
  let streak = 0;
  let cursor = range.toKey;
  while (cursor >= range.fromKey && dayMap.get(cursor)?.totalMs > 0) {
    streak += 1;
    const date = new Date(startOfDayMs(cursor));
    date.setDate(date.getDate() - 1);
    cursor = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
  const header = pageHead({
    eyebrow: 'Новый взгляд · последние 7 дней',
    title: 'Инсайты',
    subtitle: summary.totalMs
      ? `${formatDuration(summary.totalMs)} · ${formatCount(summary.activeDays, 'активный день', 'активных дня', 'активных дней')}`
      : 'Ритм недели, фокус и точки роста',
    tools: `<a class="btn btn-ghost btn-sm" href="#/stats">${icon('chart', { size: 14 })}Статистика</a>`
  });

  if (!summary.totalMs && !state.data.loading) {
    return {
      html: `<div class="insights-view view" data-view="insights">
        ${header}
        <section class="card empty-state" style="padding:56px 24px">
          ${mascot({ size: 170, mood: 'focus', variant: 'glasses' })}
          <div class="empty-state__copy">
            <h3>Пульс пока не слышен</h3>
            <p>Несколько записей — и здесь появится ваш ритм: часы продуктивности, стабильность и лучшие окна для сложной работы.</p>
            <button type="button" class="btn btn-primary" data-action="new-entry">${icon('plus', { size: 15 })}Добавить запись</button>
          </div>
        </section>
      </div>`
    };
  }

  return {
    html: `<div class="insights-view view" data-view="insights">
      ${header}
      ${state.data.error ? `<div class="error-banner">${icon('alert', { size: 15 })} ${esc(state.data.error)}</div>` : ''}
      <div class="stats-kpis insights-kpis">
        <div class="kpi"><div class="kpi__label">${icon('clock', { size: 13 })} Всего за неделю</div><div class="kpi__value">${formatDuration(summary.totalMs)}</div>${deltaText(summary.totalMs, previous.totalMs)}</div>
        <div class="kpi"><div class="kpi__label">${icon('target', { size: 13 })} Лучший фокус</div><div class="kpi__value">${formatDuration(summary.focus.ms)}</div>${deltaText(summary.focus.ms, previous.focus.ms)}</div>
        <div class="kpi"><div class="kpi__label">${icon('flame', { size: 13 })} Серия дней</div><div class="kpi__value">${streak} ${streak === 1 ? 'день' : streak < 5 ? 'дня' : 'дней'}</div><div class="kpi__delta">${streak ? 'есть записи подряд' : 'начните с одной записи'}</div></div>
        <div class="kpi"><div class="kpi__label">${icon('bell', { size: 13 })} Отвлечения</div><div class="kpi__value">${formatDuration(summary.distractions.ms)}</div>${deltaText(summary.distractions.ms, previous.distractions.ms, true)}</div>
      </div>
      <div class="insights-grid">
        <div class="insights-main">
          <section class="card pulse-card">
            <div class="chart-head">
              <div><h2>Пульс недели</h2><p>Когда на самом деле идёт работа — по дням и часам</p></div>
              <span class="badge">${peakEntry ? `пик ${String(peakEntry.hour).padStart(2, '0')}:00` : 'мало данных'}</span>
            </div>
            ${pulseCells(summary)}
          </section>
          <section class="card chart-card insight-rhythm">
            <div class="chart-head"><div><h2>Ваш ритм</h2><p>Не идеал, а то, как прошла эта неделя</p></div></div>
            <div class="insight-rhythm__grid">
              <div><span class="insight-label">Лучшее окно</span><strong>${peakEntry ? `${String(peakEntry.hour).padStart(2, '0')}:00–${String((peakEntry.hour + 1) % 24).padStart(2, '0')}:00` : '—'}</strong><small>${peakEntry ? formatDuration(peakEntry.ms) + ' в этот час' : 'появится после записей'}</small></div>
              <div><span class="insight-label">Главная тема</span><strong>${top ? esc(top.name) : '—'}</strong><small>${top ? `${formatPercent(top.ms, summary.totalMs)} времени` : 'категории появятся позже'}</small></div>
              <div><span class="insight-label">Переключения</span><strong>${summary.switches}</strong><small>${summary.switches > 20 ? 'много переключений' : 'спокойный темп'}</small></div>
            </div>
          </section>
          <section class="card chart-card">
            <div class="chart-head"><div><h2>Категории</h2><p>На что ушла неделя</p></div></div>
            ${categoryBars(summary)}
          </section>
        </div>
        <aside class="insights-side">
          <section class="card chart-card">
            <div class="chart-head"><div><h2>Что попробовать</h2><p>Маленькие эксперименты на следующую неделю</p></div></div>
            <div class="insight-notes">${suggestions(summary)}</div>
          </section>
          <section class="card chart-card">
            <div class="chart-head"><div><h2>Дни</h2><p>Записи по дням</p></div></div>
            <div class="insight-days">${summary.byDay.map((day) => `<a href="#/day/${day.key}" class="insight-day"><span>${esc(formatDayShort(day.key))}</span><strong>${day.totalMs ? formatDuration(day.totalMs) : '—'}</strong><i style="--w:${Math.max(2, (day.totalMs / Math.max(1, summary.totalMs)) * 100)}%"></i></a>`).join('')}</div>
          </section>
        </aside>
      </div>
    </div>`
  };
}
