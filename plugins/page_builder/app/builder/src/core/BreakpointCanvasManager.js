const DEVICES = ['desktop', 'tablet', 'mobile'];

// One editable document, viewed at three real browser widths. The selected breakpoint owns
// the live iframe; adjacent views mirror its DOM and select the same source IDs on click.
export default class BreakpointCanvasManager {
    constructor(builder) { this.builder = builder; this.viewport = builder.viewport; this.enabled = false; this.previews = new Map(); this.heights = {}; this.unsubscribers = []; }
    mount() {
        DEVICES.forEach((device) => {
            const host = document.createElement('div'); host.className = 'ink-breakpoint-preview'; host.hidden = true;
            const label = document.createElement('button'); label.type = 'button'; label.className = 'ink-breakpoint-label'; label.addEventListener('click', () => this.activate(device));
            const iframe = document.createElement('iframe'); iframe.title = `${device} breakpoint preview`;
            // Adjacent views are inert previews. No page-authored JavaScript runs here.
            iframe.setAttribute('sandbox', 'allow-same-origin');
            iframe.addEventListener('load', () => {
                const doc = iframe.contentDocument; if (!doc) return;
                doc.addEventListener('scroll', () => { if (doc.defaultView.scrollX || doc.defaultView.scrollY) doc.defaultView.scrollTo({ left: 0, top: 0, behavior: 'instant' }); });
                doc.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); this.activate(device, event.target.closest('[data-ink-element-id]')?.dataset.inkElementId); }, true);
                doc.addEventListener('submit', (event) => event.preventDefault(), true);
                // Each frame is as tall as its own design, like the main canvas: a phone page is
                // much longer than a desktop one, and the whole of it is what needs checking.
                this.heights[device] = this.measure(doc, device);
                this.markSelection(device);
                this.layout();
                doc.addEventListener('pointerover', (event) => this.builder.runtime.selection.hover?.(event.target.closest('[data-ink-element-id]')?.dataset.inkElementId || null));
                doc.addEventListener('pointerleave', () => this.builder.runtime.selection.hover?.(null));
                doc.addEventListener('wheel', (event) => {
                    this.viewport.onWheel(event, true, iframe);
                }, { passive: false });
            });
            host.append(label, iframe); this.viewport.stage.appendChild(host); this.previews.set(device, { host, label, iframe });
        });
        ['document:update', 'document:insert', 'document:remove', 'document:replace', 'document:move', 'document:settings', 'canvas:render'].forEach((event) => this.unsubscribers.push(this.builder.runtime.events.on(event, () => this.schedule())));
        // The selected and hovered layer are marked in every frame, so one change can be followed
        // across all three widths without switching.
        ['selection:change', 'selection:hover'].forEach((event) => this.unsubscribers.push(this.builder.runtime.events.on(event, () => this.previews.forEach((preview, device) => this.markSelection(device)))));
        this.observer = new MutationObserver(() => this.schedule());
        this.observer.observe(this.builder.iframeDoc.head, { childList: true, subtree: true, characterData: true });
        this.unsubscribers.push(this.builder.runtime.events.on('editor:mode', ({ mode }) => {
            if (mode === 'preview') { this.restoreAfterPreview = this.enabled; this.setEnabled(false); }
            else if (this.restoreAfterPreview) { this.restoreAfterPreview = false; this.setEnabled(true); }
        }));
        return this;
    }
    setEnabled(enabled) {
        this.enabled = enabled;
        document.body.classList.toggle('ink-breakpoint-overview', enabled);
        document.querySelector('[data-studio-breakpoints]')?.setAttribute('aria-pressed', String(enabled));
        this.refresh(); this.viewport.fitScale();
    }
    offsets() {
        let x = 0; const offsets = {};
        DEVICES.forEach((device) => { offsets[device] = x; x += this.viewport.sizes[device].width + 100; });
        return offsets;
    }
    totalWidth() { return DEVICES.reduce((width, device) => width + this.viewport.sizes[device].width, 200); }
    activeOffset() { return this.enabled ? this.offsets()[this.viewport.device] : 0; }
    activate(device, id) {
        const camera = { x: this.viewport.x, y: this.viewport.y, scale: this.viewport.scale, fitted: this.viewport.fitted };
        this.builder.setDevice(device);
        Object.assign(this.viewport, camera); this.viewport.applyCamera();
        if (id && this.builder.runtime.document.get(id)) this.builder.runtime.selection.select(id);
        this.refresh();
    }
    measure(doc, device) {
        const root = doc.querySelector('.ink-canvas-root');
        const screen = this.viewport.sizes[device]?.height || 800;
        const elements = root ? [...root.children].filter((node) => node.matches('.ink-element')) : [];
        if (!elements.length) return screen;
        return Math.max(screen, Math.ceil(Math.max(...elements.map((node) => node.getBoundingClientRect().bottom + doc.defaultView.scrollY))));
    }
    markSelection(device) {
        const doc = this.previews.get(device)?.iframe.contentDocument;
        if (!doc?.body || !this.enabled) return;
        const selection = this.builder.runtime.selection;
        const selected = new Set(selection.selectedIds || []);
        const hovered = selection.hoveredId || null;
        doc.querySelectorAll('.ink-bp-selected, .ink-bp-hovered').forEach((node) => node.classList.remove('ink-bp-selected', 'ink-bp-hovered'));
        selected.forEach((id) => doc.querySelector(`[data-ink-element-id="${CSS.escape(id)}"]`)?.classList.add('ink-bp-selected'));
        if (hovered && !selected.has(hovered)) doc.querySelector(`[data-ink-element-id="${CSS.escape(hovered)}"]`)?.classList.add('ink-bp-hovered');
        doc.documentElement.style.setProperty('--ink-bp-line', `${2 / (this.viewport.scale || 1)}px`);
    }
    schedule() {
        if (!this.enabled) return;
        clearTimeout(this.timer); this.timer = setTimeout(() => this.refresh(), 120);
    }
    refresh() {
        this.previews.forEach(({ host }, device) => { host.hidden = !this.enabled || device === this.viewport.device; });
        if (!this.enabled) return;
        const clone = this.builder.iframeDoc.documentElement.cloneNode(true);
        clone.querySelectorAll('script,[data-ink-editor-only]:not(.ink-el-convert-form-preview, .ink-el-convert-form-preview *),#ink-editor-canvas-styles').forEach((node) => node.remove());
        clone.querySelectorAll('.ink-is-selected').forEach((node) => node.classList.remove('ink-is-selected'));
        // Text reveals show their finished state: nothing plays here, so nothing may wait to.
        clone.querySelectorAll('.ink-rv-ready, [data-ink-text-reveal]').forEach((node) => node.classList.add('is-revealed'));
        clone.querySelectorAll('[contenteditable],[draggable]').forEach((node) => { node.removeAttribute('contenteditable'); node.removeAttribute('draggable'); });
        // The design-mode class stays: motion and reveals key their hidden start states off its
        // absence, and these frames run no scripts to play them, so without it animated content
        // would be invisible here. Editor chrome itself is gone with #ink-editor-canvas-styles.
        clone.style.removeProperty('--ink-editor-canvas-scale');
        const style = document.createElement('style'); style.textContent = 'html:has(>body),html>body{overflow:clip!important;overscroll-behavior:none}*{cursor:pointer!important}.ink-bp-selected{outline:var(--ink-bp-line,2px) solid #0099ff!important;outline-offset:calc(var(--ink-bp-line,2px) * -.5)}.ink-bp-hovered{outline:var(--ink-bp-line,2px) solid rgba(0,153,255,.55)!important;outline-offset:calc(var(--ink-bp-line,2px) * -.5)}'; clone.querySelector('head').appendChild(style);
        const source = '<!doctype html>' + clone.outerHTML;
        this.previews.forEach(({ iframe }, device) => { if (device !== this.viewport.device && iframe.srcdoc !== source) iframe.srcdoc = source; });
        this.layout();
    }
    layout() {
        if (!this.enabled) return;
        const offsets = this.offsets(), { scale, x, y } = this.viewport;
        this.previews.forEach(({ host, iframe, label }, device) => {
            host.hidden = device === this.viewport.device;
            const { width } = this.viewport.sizes[device];
            const height = this.heights[device] || this.viewport.sizes[device].height;
            host.style.cssText = `width:${width}px;height:${height}px;transform:translate(${x + offsets[device] * scale}px,${y}px) scale(${scale});--ink-preview-scale:${scale}`;
            iframe.style.height = `${height}px`; label.textContent = `${device === 'mobile' ? 'Phone' : device[0].toUpperCase() + device.slice(1)} · ${width}`;
            this.markSelection(device);
        });
    }
    destroy() { clearTimeout(this.timer); this.observer?.disconnect(); this.unsubscribers.forEach((off) => off()); this.previews.forEach(({ host }) => host.remove()); }
}
