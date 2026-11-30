import { icon } from '../icons.js';

const MAX_TOASTS = 4;
let counter = 0;

function dismiss(node) {
  if (!node || node.classList.contains('is-leaving')) return;
  node.classList.add('is-leaving');
  setTimeout(() => node.remove(), 180);
}

export function showToast(message, options = {}) {
  const root = document.getElementById('toast-root');
  if (!root) return () => {};
  const kind = options.kind || 'info';
  const action = options.action || null;
  const duration = Number(options.duration) || (action ? 7000 : 4200);
  while (root.children.length >= MAX_TOASTS) root.firstElementChild?.remove();

  const node = document.createElement('div');
  node.className = `toast toast--${kind}`;
  node.dataset.toast = String(++counter);
  node.innerHTML = `<span class="toast__icon">${icon(kind === 'error' || kind === 'warning' ? 'alert' : kind === 'success' ? 'check-circle' : 'info', { size: 18 })}</span>
    <div class="toast__content"></div>
    ${action ? `<button type="button" class="toast__action"></button>` : ''}
    <button type="button" class="toast__close" aria-label="Закрыть уведомление">${icon('x', { size: 15 })}</button>`;
  node.querySelector('.toast__content').textContent = String(message ?? '');
  const actionButton = node.querySelector('.toast__action');
  if (actionButton && action) {
    actionButton.textContent = action.label;
    actionButton.addEventListener('click', async () => {
      try {
        await action.onClick?.();
      } finally {
        dismiss(node);
      }
    });
  }
  node.querySelector('.toast__close').addEventListener('click', () => dismiss(node));
  root.append(node);

  let timer = null;
  const startTimer = () => {
    clearTimeout(timer);
    timer = setTimeout(() => dismiss(node), duration);
  };
  node.addEventListener('mouseenter', () => clearTimeout(timer));
  node.addEventListener('mouseleave', startTimer);
  startTimer();
  requestAnimationFrame(() => node.classList.add('is-in'));
  return () => dismiss(node);
}
