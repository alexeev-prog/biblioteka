import { esc } from '../dom.js';
import { icon } from '../icons.js';

let current = null;
let idCounter = 0;

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusable(root) {
  return [...root.querySelectorAll(FOCUSABLE)].filter((element) => {
    if (element.hasAttribute('hidden')) return false;
    return element.offsetParent !== null || element === document.activeElement;
  });
}

export function isModalOpen() {
  return Boolean(current);
}

export function closeModal(options = {}) {
  if (!current) return;
  const instance = current;
  current = null;
  const { layer, previousFocus, onClose } = instance;
  const finish = () => {
    layer.remove();
    if (onClose) {
      try {
        onClose();
      } catch (error) {
        console.error(error);
      }
    }
    if (previousFocus && previousFocus.isConnected && typeof previousFocus.focus === 'function') {
      previousFocus.focus();
    }
  };
  if (options.immediate) {
    finish();
    return;
  }
  layer.classList.remove('is-open');
  setTimeout(finish, 150);
}

export function openModal(options = {}) {
  if (current) closeModal({ immediate: true });
  const {
    title = '',
    subtitle = '',
    content = '',
    actions = [],
    size = 'md',
    className = '',
    dismissible = true,
    onMount = null,
    onClose = null
  } = options;
  const id = `modal-title-${++idCounter}`;
  const layer = document.createElement('div');
  layer.className = 'modal-layer';
  const previousFocus = document.activeElement;
  layer.innerHTML = `
    <div class="modal-backdrop" data-modal-backdrop></div>
    <div class="modal modal--${esc(size)} ${className}" role="dialog" aria-modal="true" aria-labelledby="${id}">
      <header class="modal-head">
        <div>
          <h2 id="${id}">${esc(title)}</h2>
          ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
        </div>
        <button class="icon-btn modal-close" type="button" data-modal-close aria-label="Закрыть">${icon('x', { size: 18 })}</button>
      </header>
      <div class="modal-body">${content}</div>
      <div class="modal-error" role="alert" hidden></div>
      ${actions.length ? `<footer class="modal-actions">${actions.map((action, index) => `
        <button type="button" class="btn ${action.kind === 'primary' ? 'btn-primary' : action.kind === 'danger' ? 'btn-danger' : action.kind === 'ghost' ? 'btn-ghost' : 'btn-secondary'}" data-modal-action="${index}">
          ${action.label}
        </button>`).join('')}</footer>` : ''}
    </div>`;
  document.getElementById('modal-root').append(layer);
  const dialog = layer.querySelector('.modal');
  const errorBox = layer.querySelector('.modal-error');
  let busy = false;

  const api = {
    root: dialog,
    layer,
    close: () => closeModal(),
    setError: (message) => {
      errorBox.textContent = String(message || '');
      errorBox.hidden = !message;
    },
    setBusy: (value) => {
      busy = Boolean(value);
      dialog.classList.toggle('is-busy', busy);
      for (const button of dialog.querySelectorAll('[data-modal-action], [data-modal-close]')) {
        button.disabled = busy;
      }
    }
  };

  layer.querySelector('[data-modal-close]')?.addEventListener('click', () => {
    if (!busy) closeModal();
  });
  layer.querySelector('[data-modal-backdrop]')?.addEventListener('click', () => {
    if (dismissible && !busy) closeModal();
  });

  const actionButtons = [...layer.querySelectorAll('[data-modal-action]')];
  const runAction = async (index) => {
    if (busy) return;
    const action = actions[index];
    if (!action) return;
    api.setError('');
    api.setBusy(true);
    try {
      await action.onClick?.(api);
      if (action.closeAfter) closeModal();
    } catch (error) {
      api.setError(error?.message || 'Не удалось выполнить действие');
    } finally {
      if (current === instance) api.setBusy(false);
    }
  };
  const instance = { layer, previousFocus, onClose };
  current = instance;

  actionButtons.forEach((button, index) => {
    button.addEventListener('click', () => runAction(index));
  });

  const primaryIndex = actions.findIndex((action) => action.kind === 'primary');
  dialog.querySelectorAll('form').forEach((form) => {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (primaryIndex >= 0) runAction(primaryIndex);
    });
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && primaryIndex >= 0) {
      const target = event.target;
      if (target instanceof HTMLInputElement && target.type !== 'checkbox' && target.type !== 'radio') {
        event.preventDefault();
        runAction(primaryIndex);
      }
    }
  });

  layer.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && dismissible && !busy) {
      event.preventDefault();
      closeModal();
      return;
    }
    if (event.key !== 'Tab') return;
    const items = focusable(dialog);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  try {
    onMount?.(api);
  } catch (error) {
    console.error(error);
    api.setError(error.message);
  }

  let activated = false;
  const activate = () => {
    if (activated || current !== instance || !layer.isConnected) return;
    activated = true;
    layer.classList.add('is-open');
    const focusTarget = dialog.querySelector('[data-autofocus], [autofocus]') || focusable(dialog)[0];
    focusTarget?.focus();
  };
  requestAnimationFrame(activate);
  // requestAnimationFrame can be paused for occluded windows; the modal must still open.
  setTimeout(activate, 80);
  return api;
}

export function confirmDialog({ title, message, confirmLabel = 'Удалить', cancelLabel = 'Отмена', danger = true, onConfirm }) {
  return openModal({
    title,
    size: 'sm',
    content: `<p class="modal-text">${esc(message)}</p>`,
    actions: [
      { label: cancelLabel, kind: 'secondary', onClick: ({ close }) => close() },
      {
        label: confirmLabel,
        kind: danger ? 'danger' : 'primary',
        onClick: async (modal) => {
          await onConfirm?.(modal);
          modal.close();
        }
      }
    ]
  });
}
