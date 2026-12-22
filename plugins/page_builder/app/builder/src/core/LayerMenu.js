import { displayKey, labelOf } from './editorCommands.js';

// The right-click menu, shared by the canvas and the Layers panel. It lives in the editor window
// rather than inside the page frame, so it stays readable at any zoom, and it lists the same
// commands (with the same keys) as the keyboard and ⌘K.
export default class LayerMenu {
    constructor(runtime) { this.runtime = runtime; }

    open({ x, y }) {
        this.close();
        const commands = (this.runtime.commands || []).filter((command) => command.menu && !(command.hideDisabled && !command.when()));
        const menu = document.createElement('div'); menu.className = 'ink-layer-menu'; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Layer actions');
        let group = null;
        [...commands].sort((a, b) => a.menu - b.menu).forEach((command) => {
            if (group !== null && command.menu !== group) menu.appendChild(document.createElement('hr'));
            group = command.menu;
            const item = document.createElement('button'); item.type = 'button'; item.setAttribute('role', 'menuitem'); item.dataset.command = command.id;
            item.disabled = !command.when(); item.classList.toggle('is-danger', Boolean(command.danger));
            const label = document.createElement('span'); label.textContent = labelOf(command); item.appendChild(label);
            if (command.keys[0]) { const key = document.createElement('kbd'); key.textContent = displayKey(command.keys[0]); item.appendChild(key); }
            item.addEventListener('click', () => { this.close(); command.run(); });
            menu.appendChild(item);
        });
        document.body.appendChild(menu);
        menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - menu.offsetWidth - 8))}px`;
        menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - menu.offsetHeight - 8))}px`;
        menu.addEventListener('contextmenu', (event) => event.preventDefault());
        menu.addEventListener('keydown', (event) => {
            const items = [...menu.querySelectorAll('button:not(:disabled)')], at = items.indexOf(document.activeElement);
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); event.stopPropagation(); items[(at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus(); }
        });
        this.menu = menu; menu.tabIndex = -1; menu.focus({ preventScroll: true });
    }

    close() { const open = Boolean(this.menu); this.menu?.remove(); this.menu = null; return open; }
}
