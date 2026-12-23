import BreakpointCanvasManager from './BreakpointCanvasManager.js';
import CanvasChromeManager from './CanvasChromeManager.js';
import PanelManager from './PanelManager.js';
import { renderIcon } from './icons.js';
import { editText, setOpacity } from './layerActions.js';
import { uploadMedia } from './MediaPicker.js';

const pixels = (size) => ({ size, unit: 'px' });
const gap = (size) => ({ row: size, column: size, unit: 'px', linked: true });
const cells = (runtime, count, height = () => 80) => Array.from({ length: count }, (_, index) => {
    const cell = runtime.create('frame'); Object.assign(cell.styles.desktop.base, { 'flex-grow': 1, 'min-height': pixels(height(index)), 'background-color': '#ececec' }); return cell;
});
const DRAW_PRESETS = {
    stack: () => ({ label: 'Stack', base: { display: 'flex', 'flex-direction': 'column', gap: gap(16) } }),
    rectangle: () => ({ label: 'Rectangle', base: { 'background-color': '#d9d9d9' } }),
    rounded: () => ({ label: 'Rounded', base: { 'background-color': '#d9d9d9', 'border-radius': pixels(16) } }),
    oval: () => ({ label: 'Oval', base: { 'background-color': '#d9d9d9', 'border-radius': { top: 50, right: 50, bottom: 50, left: 50, unit: '%', linked: true } } }),
    rows: (runtime) => ({ label: 'Rows', base: { display: 'flex', 'flex-direction': 'column', gap: gap(16) }, children: cells(runtime, 2) }),
    columns: (runtime) => ({ label: 'Columns', base: { display: 'flex', 'flex-direction': 'row', gap: gap(16) }, children: cells(runtime, 2) }),
    grid: (runtime) => ({ label: 'Grid', base: { display: 'grid', 'grid-template-columns': 'repeat(2, minmax(0, 1fr))', gap: gap(16) }, children: cells(runtime, 4) }),
    masonry: (runtime) => ({ label: 'Masonry', base: { display: 'masonry', 'masonry-columns': 2, gap: gap(16) }, children: cells(runtime, 5, (index) => [120, 72, 88, 136, 72][index]) }),
};

// Source-owned workspace coordination. Every design action goes through the live runtime;
// navigation, zoom and panel state never become part of the page document.
export default class StudioManager {
    constructor(builder) { this.builder = builder; this.runtime = builder.runtime; this.tool = 'select'; this.revision = 0; this.savedRevision = 0; this.abort = new AbortController(); this.unsubscribers = []; }

    mount() {
        const host = document.getElementById('LayersContainer');
        if (!host) return this;
        this.layers = new PanelManager({ runtime: this.runtime, container: host, role: 'navigator' }).mount();
        document.querySelectorAll('[data-explorer]').forEach((button) => button.addEventListener('click', () => this.openExplorer(button.dataset.explorer), { signal: this.abort.signal }));
        document.querySelectorAll('[data-studio-insert]').forEach((button) => button.addEventListener('click', () => { const type = button.dataset.studioInsert; if (type === 'text') this.insertText(); else if (type === 'pen') this.builder.vector.pen(); else if (type === 'stack') this.draw('stack'); else this.insert(type); }, { signal: this.abort.signal }));
        document.querySelector('[data-action="studio-finder"]')?.addEventListener('click', () => this.builder.finder.show(), { signal: this.abort.signal });
        this.openExplorer(this.runtime.document.data.children.length ? 'layers' : 'insert');
        this.builder.breakpoints = new BreakpointCanvasManager(this.builder).mount();
        document.querySelector('[data-studio-breakpoints]')?.addEventListener('click', () => this.builder.breakpoints.setEnabled(!this.builder.breakpoints.enabled), { signal: this.abort.signal });
        this.renderTools();
        this.canvasChrome = new CanvasChromeManager(this.builder).mount();
        this.on('history:change', () => { this.revision++; this.renderSaveStatus(); this.scheduleAutosave(); });
        // Work is never only in the tab: edits (the author's and the AI's) save as a draft shortly
        // after they stop, and leaving with unsaved work asks first. Publishing stays a deliberate act.
        window.addEventListener('beforeunload', (event) => {
            if (this.revision === this.savedRevision) return;
            event.preventDefault(); event.returnValue = '';
        }, { signal: this.abort.signal });
        this.on('frame:draw-end', () => this.setTool('select'));
        this.on('frame:draw', () => this.setTool('frame', false));
        this.on('selection:change', () => { if (!this.runtime.dragDrop.frameDraw && this.tool !== 'comment') this.setTool('select'); });
        this.on('viewport:change', ({ scale }) => {
            this.zoomLabel.textContent = `${Math.round(scale * 100)}%`;
            if (this.zoomInput) this.zoomInput.value = Math.round(scale * 100);
        });
        this.on('editor:mode', ({ mode }) => { this.setTool('select'); this.toolbar.hidden = mode !== 'design'; });
        ['customCss', 'customJs'].forEach((id) => document.getElementById(id)?.addEventListener('input', () => { this.revision++; this.renderSaveStatus(); }, { signal: this.abort.signal }));
        this.builder.iframeDoc.addEventListener('keyup', (event) => this.releaseSpace(event), { signal: this.abort.signal });
        document.addEventListener('keyup', (event) => this.releaseSpace(event), { signal: this.abort.signal });
        window.addEventListener('blur', () => this.releaseSpace({ code: 'Space' }), { signal: this.abort.signal });
        return this;
    }

    on(name, handler) { this.unsubscribers.push(this.runtime.events.on(name, handler)); }

    destroy() {
        clearTimeout(this.autosaveTimer); this.abort.abort(); this.unsubscribers.forEach((off) => off()); this.unsubscribers = [];
        this.canvasChrome?.destroy(); this.layers?.destroy(); this.toolbar?.remove();
    }

    openExplorer(screen) {
        this.screen = screen;
        const layers = document.getElementById('LayersContainer');
        const library = document.getElementById('WidgetsContainer');
        if (!layers || !library) return;
        layers.hidden = screen !== 'layers'; library.hidden = screen === 'layers'; library.style.display = screen === 'layers' ? 'none' : '';
        if (['page', 'insert', 'history'].includes(screen)) { this.runtime.panel.route = screen === 'page' ? 'site' : screen === 'insert' ? 'elements' : 'history'; this.runtime.panel.render(); }
        document.querySelectorAll('[data-explorer]').forEach((button) => {
            const active = button.dataset.explorer === screen;
            button.classList.toggle('is-active', active); button.setAttribute('aria-pressed', String(active));
        });
    }

    renderTools() {
        this.toolbar = document.createElement('div'); this.toolbar.className = 'ink-canvas-toolbar'; this.toolbar.setAttribute('role', 'toolbar'); this.toolbar.setAttribute('aria-label', 'Canvas tools');
        const button = (label, icon, action, tool) => {
            const el = document.createElement('button'); el.type = 'button'; el.title = label; el.setAttribute('aria-label', label);
            el.appendChild(renderIcon(document, `lucide:${icon}`, 'ink-studio-icon'));
            if (tool) { el.dataset.studioTool = tool; el.setAttribute('aria-pressed', String(tool === this.tool)); }
            el.addEventListener('click', action); this.toolbar.appendChild(el); return el;
        };
        button('Select (V)', 'mouse-pointer-2', () => this.setTool('select'), 'select');
        button('Pan (H · hold Space)', 'hand', () => this.setTool('hand'), 'hand');
        this.toolbar.appendChild(document.createElement('hr'));
        button('Comment (C)', 'message-circle', () => this.setTool('comment'), 'comment');
        this.zoomLabel = document.createElement('button'); this.zoomLabel.type = 'button'; this.zoomLabel.className = 'ink-studio-zoom'; this.zoomLabel.textContent = '100%'; this.zoomLabel.title = 'Zoom options'; this.zoomLabel.setAttribute('aria-label', 'Zoom options'); this.zoomLabel.setAttribute('aria-expanded', 'false');
        this.zoomLabel.addEventListener('click', () => { this.zoomMenu.hidden = !this.zoomMenu.hidden; this.zoomLabel.setAttribute('aria-expanded', String(!this.zoomMenu.hidden)); if (!this.zoomMenu.hidden) { this.zoomInput.value = Math.round(this.builder.viewport.scale * 100); this.zoomInput.focus(); this.zoomInput.select(); } }); this.toolbar.appendChild(this.zoomLabel);
        this.zoomMenu = document.createElement('div'); this.zoomMenu.className = 'ink-studio-zoom-menu'; this.zoomMenu.hidden = true;
        this.zoomInput = document.createElement('input'); this.zoomInput.type = 'number'; this.zoomInput.min = 10; this.zoomInput.max = 400; this.zoomInput.setAttribute('aria-label', 'Zoom percentage');
        const closeZoom = () => { this.zoomMenu.hidden = true; this.zoomLabel.setAttribute('aria-expanded', 'false'); };
        const setZoom = () => { if (this.zoomInput.value !== '') this.builder.viewport.setScale(Number(this.zoomInput.value) / 100); closeZoom(); };
        this.zoomInput.addEventListener('change', setZoom);
        this.zoomInput.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); setZoom(); } if (event.key === 'Escape') closeZoom(); });
        const label = document.createElement('label'); label.textContent = 'Zoom %'; label.appendChild(this.zoomInput); this.zoomMenu.appendChild(label);
        [['Zoom in (+)', () => this.builder.viewport.setScale(this.builder.viewport.scale * 1.2)], ['Zoom out (−)', () => this.builder.viewport.setScale(this.builder.viewport.scale / 1.2)], ['Zoom to selection (Shift + 2)', () => this.builder.viewport.focusSelection()], ['Fit canvas', () => this.builder.viewport.fitScale()], ['100%', () => this.builder.viewport.setScale(1)], ['200%', () => this.builder.viewport.setScale(2)]].forEach(([text, action]) => {
            const option = document.createElement('button'); option.type = 'button'; option.textContent = text; option.addEventListener('click', () => { action(); closeZoom(); }); this.zoomMenu.appendChild(option);
        });
        this.toolbar.appendChild(this.zoomMenu);
        document.addEventListener('pointerdown', (event) => { if (!this.zoomMenu.contains(event.target) && !this.zoomLabel.contains(event.target)) closeZoom(); }, { signal: this.abort.signal });
        document.querySelector('.ink-canvas-stage').appendChild(this.toolbar);
        this.setTool('select');
    }

    setTool(tool, arm = true) {
        if (tool !== 'select' && this.builder.vector?.active) this.builder.vector.exit();
        this.tool = tool;
        this.builder.collaboration?.setCommentMode(tool === 'comment');
        if (tool !== 'frame') this.runtime.dragDrop.cancelFrameDraw();
        if (tool === 'frame' && arm) this.runtime.panel.insertDefinition('frame');
        this.builder.viewport.setPanMode(tool === 'hand' || this.spaceHeld);
        this.toolbar?.querySelectorAll('[data-studio-tool]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.studioTool === tool)));
    }

    insert(type) {
        if (this.builder.mode !== 'design') return;
        this.runtime.panel.insertionParentId = null;
        this.runtime.panel.insertDefinition(type);
        if (type !== 'frame') this.setTool('select');
    }

    releaseSpace(event) {
        if (event.code !== 'Space' || !this.spaceHeld) return;
        this.spaceHeld = false; this.builder.viewport.setPanMode(this.tool === 'hand');
    }

    // Keys that act while held or depend on what is selected; everything else is a command.
    onKeyDown(event, key) {
        const arrow = key.match(/^(shift\+)?arrow(left|right|up|down)$/);
        if (arrow && this.nudge(event.key, arrow[1] ? 10 : 1)) { event.preventDefault(); return true; }
        if (key === 'space') { event.preventDefault(); if (!event.repeat) { this.spaceHeld = true; this.builder.viewport.setPanMode(true); } return true; }
        if (/^[0-9]$/.test(key)) {
            event.preventDefault();
            if (this.runtime.selection.selectedId) setOpacity(this.runtime, key === '0' ? 1 : Number(key) / 10);
            else if (key === '0') this.builder.viewport.setScale(1);
            return true;
        }
        return false;
    }

    // Draw a shape or a ready-made layout: the same drag as Frame, already styled.
    draw(preset) {
        if (this.builder.mode !== 'design') return;
        this.runtime.panel.insertionParentId = null;
        this.runtime.events.emit('frame:draw', { parentId: null, preset: DRAW_PRESETS[preset](this.runtime) });
    }

    // T drops a text layer after the selection and puts the cursor in it.
    insertText() {
        this.insert('paragraph');
        requestAnimationFrame(() => editText(this.runtime));
    }

    rename() {
        const { selectedId } = this.runtime.selection; const node = this.runtime.document.get(selectedId); if (!node) return;
        this.openExplorer('layers'); this.layers.revealNavigatorSelection(); this.layers.render();
        const button = this.layers.container.querySelector(`[data-ink-navigator-id="${CSS.escape(selectedId)}"]`);
        if (button) { button.scrollIntoView({ block: 'nearest' }); this.layers.renameNavigatorNode(node, button); }
    }

    // Pick a file and place it where the next layer would go.
    uploadImage() {
        const url = this.builder.assetUploadHandler || '/builder/upload_asset';
        uploadMedia(url, 'image/*', (src) => { this.insert('image'); this.runtime.update(this.runtime.selection.selectedId, { settings: { src } }, 'Add image'); });
    }

    // Preview the next smaller or larger screen.
    stepDevice(by) {
        const buttons = ['desktop', 'tablet', 'mobile'], at = buttons.indexOf(this.builder.viewport.device);
        document.getElementById(`${buttons[(at + by + 3) % 3]}ModeButton`)?.click();
    }

    // Take a colour from anywhere on screen for the selected layer: its words, or its fill.
    async sampleColour() {
        const ids = [...this.runtime.selection.selectedIds]; if (!ids.length || !window.EyeDropper) return;
        let colour; try { colour = (await new window.EyeDropper().open()).sRGBHex; } catch { return; }
        this.runtime.history.begin('Sample colour');
        ids.forEach((id) => { const node = this.runtime.document.get(id); if (node && !node.settings.locked) this.runtime.update(id, { styles: { [this.runtime.responsive.device]: { base: ['heading', 'paragraph', 'link', 'icon'].includes(node.type) ? { color: colour } : { background: '', 'background-color': colour } } } }, 'Sample colour'); });
        this.runtime.history.commit();
    }

    collapseLayers() { this.layers.expandedNodes.clear(); this.layers.persistNavigatorExpansion(); this.layers.render(); }

    nudge(key, distance) {
        const horizontal = key === 'ArrowLeft' || key === 'ArrowRight';
        const sign = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1;
        const ids = [...this.runtime.selection.selectedIds];
        const changes = ids.filter((id) => !this.runtime.document.pathTo(id).slice(0, -1).some((node) => ids.includes(node.id))).map((id) => {
            const node = this.runtime.document.get(id), element = this.runtime.canvas.instances.get(id)?.element;
            if (!node || node.settings.locked || !element) return null;
            const style = element.ownerDocument.defaultView.getComputedStyle(element);
            if (!['absolute', 'fixed'].includes(style.position)) return null;
            const primary = horizontal ? 'left' : 'top', opposite = horizontal ? 'right' : 'bottom';
            const side = style[primary] === 'auto' ? opposite : primary;
            const value = (parseFloat(style[side]) || 0) + distance * sign * (side === primary ? 1 : -1);
            return { id, before: structuredClone(node.styles), patch: { [this.runtime.responsive.device]: { base: { [side]: { size: value, unit: 'px' } } } } };
        }).filter(Boolean);
        if (!changes.length) return this.reorder(ids, sign);
        this.runtime.history.execute({ label: 'Nudge selection',
            do: () => changes.forEach(({ id, patch }) => this.runtime.document.update(id, { styles: patch })),
            undo: () => changes.forEach(({ id, before }) => { const node = this.runtime.document.get(id); if (node) { node.styles = structuredClone(before); this.runtime.events.emit('document:update', { id, patch: { styles: before } }); } }),
        });
        return true;
    }

    // Arrow keys on a layer that sits in a stack (not positioned) move it one place earlier or
    // later among its siblings, as Framer does, so a card or a section can be reordered from the
    // keyboard. The selection stays on the moved layer and one undo puts it back.
    reorder(ids, sign) {
        if (ids.length !== 1) return false;
        const id = ids[0]; const node = this.runtime.document.get(id);
        if (!node || node.settings.locked) return false;
        const parent = this.runtime.document.parentOf(id);
        const siblings = parent ? parent.children : this.runtime.document.data.children;
        const index = siblings.findIndex((child) => child.id === id);
        const next = index + sign;
        if (index < 0 || next < 0 || next >= siblings.length) return true; // at an end: swallow the key, do nothing
        this.runtime.move(id, { parentId: parent?.id || null, index: sign > 0 ? index + 2 : index - 1 });
        this.runtime.selection.select(id);
        return true;
    }

    renderSaveStatus(state) {
        const status = document.querySelector('[data-save-status]');
        if (status) status.textContent = state || (this.revision === this.savedRevision ? 'Saved' : 'Save draft');
        document.getElementById('draftSaveButton')?.classList.toggle('is-unsaved', this.revision !== this.savedRevision);
    }

    // A save that fails must say so where the author is looking, with the server's reason, and stay
    // until they act on it. A silent "Retry save" reads like a saved page.
    showSaveError(error) {
        let notice = document.getElementById('inkSaveError');
        if (!notice) {
            notice = document.createElement('div');
            notice.id = 'inkSaveError'; notice.className = 'ink-save-error'; notice.setAttribute('role', 'alert');
            notice.innerHTML = '<strong>Your changes are not saved.</strong><span data-reason></span><button type="button" data-retry>Try again</button><button type="button" data-dismiss aria-label="Dismiss">×</button>';
            notice.querySelector('[data-retry]').addEventListener('click', () => { notice.remove(); this.saveDraft(); });
            notice.querySelector('[data-dismiss]').addEventListener('click', () => notice.remove());
            document.body.appendChild(notice);
        }
        notice.querySelector('[data-reason]').textContent = String(error?.message || 'The server did not accept the save.').replace(/^Forbidden:\s*/, '');
    }

    scheduleAutosave(delay = 2500) {
        clearTimeout(this.autosaveTimer);
        if (typeof window.persistBuilderDocument !== 'function') return;
        this.autosaveTimer = setTimeout(() => {
            if (this.revision === this.savedRevision) return;
            if (this.saving || document.getElementById('inkSaveError')) return this.scheduleAutosave(delay);
            this.saveDraft();
        }, delay);
    }

    async saveDraft() {
        if (this.saving || typeof window.persistBuilderDocument !== 'function') return;
        window.applyCustomCode?.();
        const revision = this.revision; this.saving = true; this.renderSaveStatus('Saving…');
        const button = document.getElementById('draftSaveButton'); if (button) button.disabled = true;
        try {
            const payload = await window.persistBuilderDocument(false);
            if (payload.preview_url) window.previewPageUrl = payload.preview_url;
            this.savedRevision = revision; this.renderSaveStatus();
            if (this.revision !== revision) this.scheduleAutosave();
            return payload;
        } catch (error) {
            this.renderSaveStatus('Retry save');
            this.showSaveError(error);
            console.error(error);
            return { ok: false, error: error?.message || 'Save failed' };
        }
        finally { this.saving = false; if (button) button.disabled = false; }
    }
}
