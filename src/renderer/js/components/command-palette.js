import { esc } from '../dom.js';
import { icon } from '../icons.js';
import { openModal } from './modal.js';

function matches(command, query) {
  if (!query) return true;
  const haystack = `${command.label} ${command.hint || ''} ${command.keywords || ''}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((part) => haystack.includes(part));
}

export function openCommandPalette(commands = []) {
  let active = 0;
  let visible = commands;
  const content = `<div class="command-palette">
    <label class="command-search">
      ${icon('search', { size: 16 })}
      <input type="text" name="command" placeholder="Что сделать? Например, «новая запись»" autocomplete="off" spellcheck="false" data-command-input data-autofocus>
      <span class="kbd">Esc</span>
    </label>
    <div class="command-list" data-command-list role="listbox" aria-label="Быстрые действия"></div>
    <div class="command-foot"><span>↑ ↓ выбрать</span><span>Enter выполнить</span></div>
  </div>`;

  return openModal({
    title: 'Быстрые действия',
    subtitle: 'Перейдите в раздел или запустите действие без мыши',
    content,
    size: 'md',
    className: 'command-modal',
    onMount: (modal) => {
      const input = modal.root.querySelector('[data-command-input]');
      const list = modal.root.querySelector('[data-command-list]');

      const draw = () => {
        if (!visible.length) {
          list.innerHTML = `<div class="command-empty">Ничего не нашлось. Попробуйте другое слово.</div>`;
          return;
        }
        active = Math.max(0, Math.min(active, visible.length - 1));
        list.innerHTML = visible.map((command, index) => `
          <button type="button" class="command-row ${index === active ? 'is-active' : ''}" data-command-id="${esc(command.id)}" role="option" aria-selected="${index === active}">
            <span class="command-row__icon">${icon(command.icon || 'activity', { size: 16 })}</span>
            <span class="command-row__copy"><strong>${esc(command.label)}</strong>${command.hint ? `<small>${esc(command.hint)}</small>` : ''}</span>
            ${command.kbd ? `<span class="kbd">${esc(command.kbd)}</span>` : ''}
          </button>`).join('');
      };

      const run = (command) => {
        if (!command) return;
        modal.close();
        setTimeout(() => command.run?.(), 0);
      };

      const choose = (next) => {
        active = Math.max(0, Math.min(next, visible.length - 1));
        draw();
        list.querySelector('.command-row.is-active')?.scrollIntoView({ block: 'nearest' });
      };

      input.addEventListener('input', () => {
        visible = commands.filter((command) => matches(command, input.value));
        active = 0;
        draw();
      });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          choose(active + 1);
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          choose(active - 1);
        } else if (event.key === 'Enter') {
          event.preventDefault();
          run(visible[active]);
        }
      });
      list.addEventListener('click', (event) => {
        const row = event.target.closest('[data-command-id]');
        if (!row) return;
        run(commands.find((command) => command.id === row.dataset.commandId));
      });
      draw();
    }
  });
}
