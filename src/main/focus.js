import { sanitizeText, ValidationError } from '../shared/entry.js';

export class FocusService {
  constructor({ onComplete, onChange, now }) {
    this.onComplete = onComplete || (() => {});
    this.onChange = onChange || (() => {});
    this.now = now || (() => Date.now());
    this.state = null;
    this.lastCompleted = null;
  }

  get() {
    if (!this.state) {
      return { active: false, lastCompleted: this.lastCompleted };
    }
    const now = this.now();
    return {
      active: true,
      startedAt: this.state.startedAt,
      endsAt: this.state.endsAt,
      minutes: this.state.minutes,
      title: this.state.title,
      categoryId: this.state.categoryId,
      switches: this.state.switches,
      elapsedMs: Math.max(0, now - this.state.startedAt),
      remainingMs: this.state.endsAt ? Math.max(0, this.state.endsAt - now) : null,
      lastCompleted: this.lastCompleted
    };
  }

  start({ minutes, title, categoryId } = {}) {
    if (this.state) throw new ValidationError('Режим фокуса уже включён', 'focus');
    const value = Math.trunc(Number(minutes));
    const safeMinutes = Number.isFinite(value) && value > 0 ? Math.min(480, value) : 0;
    const cleanTitle = sanitizeText(title, 120) || 'Фокус';
    const now = this.now();
    this.state = {
      startedAt: now,
      endsAt: safeMinutes ? now + safeMinutes * 60_000 : null,
      minutes: safeMinutes,
      title: cleanTitle,
      categoryId: categoryId || 'other',
      switches: 0
    };
    this.onChange(this.get());
    return this.get();
  }

  countSwitch() {
    if (!this.state) return;
    this.state.switches += 1;
    this.onChange(this.get());
  }

  stop({ completed = false } = {}) {
    if (!this.state) return { stopped: false, session: null };
    const state = this.state;
    const now = this.now();
    this.state = null;
    const session = {
      startedAt: state.startedAt,
      endedAt: now,
      plannedMinutes: state.minutes,
      elapsedMs: Math.max(0, now - state.startedAt),
      title: state.title,
      categoryId: state.categoryId,
      switches: state.switches,
      completed
    };
    this.lastCompleted = session;
    if (completed) this.onComplete(session);
    this.onChange(this.get());
    return { stopped: true, session };
  }

  tick() {
    if (this.state && this.state.endsAt && this.now() >= this.state.endsAt) {
      this.stop({ completed: true });
      return true;
    }
    return false;
  }
}
