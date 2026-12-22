import LayerMenu from './LayerMenu.js';

export default class ContextMenuManager {
    constructor({ runtime, canvas } = {}) {
        this.runtime = runtime;
        this.canvas = canvas;
        this.document = canvas.ownerDocument;
        this.menu = new LayerMenu(runtime);
        this.abort = new AbortController();
    }

    mount() {
        const { signal } = this.abort;
        const outside = (event) => { if (!this.menu.menu?.contains(event.target)) this.menu.close(); };
        this.canvas.addEventListener('contextmenu', (event) => this.onContextMenu(event), { signal });
        // The canvas is another document: a click there never reaches the editor window, so both
        // are watched.
        [this.document, document].forEach((owner) => {
            owner.addEventListener('pointerdown', outside, { capture: true, signal });
            owner.addEventListener('keydown', (event) => { if (event.key === 'Escape' && this.menu.close()) { event.preventDefault(); event.stopPropagation(); } }, { capture: true, signal });
        });
        window.addEventListener('resize', () => this.menu.close(), { signal });
        window.addEventListener('blur', (event) => { if (event.target === window && document.activeElement !== this.document.defaultView?.frameElement) this.menu.close(); }, { signal });
        return this;
    }

    onContextMenu(event) {
        const element = event.target.closest?.('[data-ink-element-id]');
        if (!element || event.target.closest('[data-ink-inline-editing="true"]')) return;
        event.preventDefault(); event.stopPropagation();
        const id = element.dataset.inkElementId;
        // Keep an existing multi-selection intact so right-click actions can act on it.
        if (!this.runtime.selection.selectedIds.has(id)) this.runtime.selection.select(id);
        const frame = this.document.defaultView?.frameElement;
        const rect = frame?.getBoundingClientRect() || { left: 0, top: 0, width: 1 };
        const scale = frame ? rect.width / (frame.offsetWidth || rect.width) : 1;
        this.menu.open({ x: rect.left + event.clientX * scale, y: rect.top + event.clientY * scale });
    }

    destroy() { this.menu.close(); this.abort.abort(); }
}
