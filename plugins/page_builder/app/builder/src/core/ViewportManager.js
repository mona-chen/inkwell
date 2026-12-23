const DEFAULTS = { desktop: { width: 1440, height: 900 }, tablet: { width: 768, height: 1024 }, mobile: { width: 375, height: 667 } };
const editable = (target) => target?.isContentEditable || target?.closest?.('input,textarea,select');

// Where the camera has to be for a layer to be in view: unchanged when it already is, centred when it
// fits, and its top edge near the top of the stage when it is taller than the stage.
export function revealCamera(camera, rect, stage, { top = 72, bottom = 84, side = 24 } = {}) {
    const place = (at, start, size, length, before, after) => {
        const from = at + start * camera.scale, extent = size * camera.scale, room = length - before - after;
        if (extent > room) return from <= before + 1 && from + extent >= length - after - 1 ? at : before - start * camera.scale;
        return from >= before && from + extent <= length - after ? at : before + (room - extent) / 2 - start * camera.scale;
    };
    return { x: place(camera.x, rect.left, rect.width, stage.width, side, side), y: place(camera.y, rect.top, rect.height, stage.height, top, bottom) };
}

// Real iframe dimensions retain browser breakpoints. The surrounding editor camera owns
// translation and scale; panning never changes the design or writes element positions.
export default class ViewportManager {
    constructor(builder) {
        this.builder = builder; this.device = 'desktop'; this.scale = 1; this.x = 0; this.y = 56; this.sizes = structuredClone(DEFAULTS);
        // The frame height follows the design until the author pins it. A page that grows past the
        // frame must never hide its own content behind a resize the author has to remember to drag.
        this.autoHeight = { desktop: true, tablet: true, mobile: true };
    }
    mount(container) {
        this.container = container; this.stage = container.parentElement;
        this.renderBar(); this.renderHandles();
        this.panSurface = document.createElement('div'); this.panSurface.className = 'ink-pan-surface'; this.panSurface.hidden = true;
        this.stage.appendChild(this.panSurface);
        this.stage.addEventListener('pointerdown', (event) => this.startPan(event));
        this.stage.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });
        this.builder.iframeDoc.addEventListener('wheel', (event) => this.onWheel(event, true), { passive: false });
        this.builder.iframeDoc.addEventListener('scroll', () => {
            const view = this.builder.iframeDoc.defaultView;
            if (this.builder.mode === 'design' && (view.scrollX || view.scrollY)) view.scrollTo({ left: 0, top: 0, behavior: 'instant' });
        });
        this.resizeObserver = new ResizeObserver(() => { if (this.fitted) this.fitScale(); });
        this.resizeObserver.observe(this.stage);
        // Fonts, images and reflow settle after the last document event, so the frame also follows
        // the design's own box. The observer re-measures the content (never the frame, which it is
        // about to change), so it settles instead of chasing itself.
        const canvasRoot = this.builder.iframeDoc.querySelector('.ink-canvas-root');
        if (canvasRoot) { this.contentObserver = new ResizeObserver(() => this.syncHeightToContent()); this.contentObserver.observe(canvasRoot); }
        return this;
    }
    renderBar() {
        this.bar = document.createElement('div'); this.bar.className = 'ink-v2-responsive-bar';
        this.bar.innerHTML = `<strong data-device-label>Desktop</strong><span class="ink-viewport-primary">Breakpoint</span><div class="ink-v2-viewport-size"><label>W <input aria-label="Viewport width" type="number" min="240" max="3840" data-width></label><label>H <input aria-label="Viewport height" title="Frame height — extend to reveal more of the page" type="number" min="320" max="20000" data-height></label><button type="button" data-fit-content aria-label="Fit frame height to content" title="Fit height to content">↕</button></div>`;
        this.widthInput = this.bar.querySelector('[data-width]'); this.heightInput = this.bar.querySelector('[data-height]');
        // Typing a width re-crops the frame and keeps following the content; typing a height is a
        // decision about the page frame, so it pins that device until Fit to content re-arms it.
        const applySize = (manual) => { this.setSize(Number(this.widthInput.value), Number(this.heightInput.value), { manual }); if (this.fitted) this.fitScale(); };
        this.widthInput.addEventListener('change', () => applySize(false));
        this.heightInput.addEventListener('change', () => applySize(true));
        this.fitButton = this.bar.querySelector('[data-fit-content]');
        this.fitButton.addEventListener('click', () => this.fitContentHeight());
        this.container.prepend(this.bar);
    }
    renderHandles() {
        this.handles = ['w', 'e', 's'].map((edge) => {
            const handle = document.createElement('div'); handle.className = `ink-v2-viewport-handle is-${edge}`; handle.dataset.edge = edge;
            handle.tabIndex = 0; handle.setAttribute('role', 'separator'); handle.setAttribute('aria-orientation', edge === 's' ? 'horizontal' : 'vertical');
            handle.setAttribute('aria-label', edge === 's' ? 'Resize frame height' : 'Resize frame width');
            handle.title = edge === 's' ? 'Drag to extend the page · Double-click to fit content' : 'Drag to resize frame width';
            handle.addEventListener('pointerdown', (event) => this.startResize(event, edge));
            if (edge === 's') handle.addEventListener('dblclick', () => this.fitContentHeight());
            handle.addEventListener('keydown', (event) => {
                const direction = edge === 's' ? { ArrowUp: -1, ArrowDown: 1 } : { ArrowLeft: edge === 'w' ? 1 : -1, ArrowRight: edge === 'w' ? -1 : 1 };
                if (!direction[event.key]) return;
                event.preventDefault(); event.stopPropagation();
                const { width, height } = this.sizes[this.device], delta = direction[event.key] * (event.shiftKey ? 10 : 1);
                this.setSize(width + (edge === 's' ? 0 : delta), height + (edge === 's' ? delta : 0), { manual: edge === 's' }); this.applyCamera();
            });
            this.container.appendChild(handle); return handle;
        });
    }
    // The design's own bottom edge, measured from the elements rather than documentElement
    // .scrollHeight (which is never smaller than the frame, so it can only ever agree).
    contentBottom() {
        const root = this.builder.iframeDoc?.querySelector?.('.ink-canvas-root');
        if (!root) return null;
        const elements = [...root.children].filter((node) => node.matches('.ink-element'));
        if (!elements.length) return null;
        // Never shorter than one screen of this device: a page with one small section is still a
        // page, and the frame must not jump from 900px to 320px on the first edit. It only grows.
        return Math.max(DEFAULTS[this.device].height, Math.ceil(Math.max(...elements.map((node) => node.getBoundingClientRect().bottom))));
    }
    followsContent(device = this.device) { return this.autoHeight[device] !== false; }
    // Called after the design changes. Only ever moves the frame edge: the camera, the page data,
    // and the authored heights of elements are untouched, so this can never fight an edit.
    syncHeightToContent() {
        if (!this.followsContent()) return false;
        const bottom = this.contentBottom();
        if (bottom === null || Math.abs(bottom - this.sizes[this.device].height) < 2) return false;
        this.setSize(this.sizes[this.device].width, bottom, { manual: false });
        return true;
    }
    fitContentHeight() {
        const bottom = this.contentBottom();
        if (bottom === null) return;
        this.autoHeight[this.device] = true;
        this.setSize(this.sizes[this.device].width, bottom, { manual: false });
        this.applyCamera(); this.syncAffordance();
    }
    // The fit control shows whether the frame is following the design or pinned to a typed height.
    syncAffordance() {
        if (!this.fitButton) return;
        const auto = this.followsContent();
        this.fitButton.classList.toggle('is-active', auto);
        this.fitButton.setAttribute('aria-pressed', String(auto));
        this.fitButton.title = auto ? 'Following content — the frame grows with the design. Click to re-fit.' : 'Fit height to content';
        if (this.heightInput) this.heightInput.title = auto ? 'Frame height — follows the content' : 'Frame height — pinned to the height you set';
    }
    setDevice(device) {
        if (!DEFAULTS[device]) return;
        this.device = device; this.container.dataset.inkViewportDevice = device;
        this.bar.querySelector('[data-device-label]').textContent = `${device[0].toUpperCase() + device.slice(1)} · ${this.sizes[device].width}`;
        ['desktop', 'tablet', 'mobile'].forEach((name) => { const button = document.getElementById(`${name}ModeButton`); button?.classList.toggle('active', name === device); button?.setAttribute('aria-pressed', String(name === device)); });
        const dimensions = this.sizes[device]; this.setSize(dimensions.width, dimensions.height, { manual: false }); this.fitScale(); this.builder.breakpoints?.refresh(); this.syncHeightToContent();
    }
    // `manual` marks a deliberate height change -- the H field, the S grip, the arrow keys, or a
    // programmatic SetSize call -- which pins this device's frame until Fit to content re-arms it.
    setSize(width, height, { manual = true } = {}) {
        width = Math.round(Math.max(240, Math.min(3840, Number.isFinite(width) && width > 0 ? width : DEFAULTS[this.device].width))); height = Math.round(Math.max(320, Math.min(20000, Number.isFinite(height) && height > 0 ? height : DEFAULTS[this.device].height)));
        if (manual) this.autoHeight[this.device] = false;
        this.sizes[this.device] = { width, height };
        this.syncAffordance();
        this.container.style.width = `${width}px`; this.container.style.height = `${height}px`; this.builder.iframe.style.width = '100%'; this.builder.iframe.style.height = `${height}px`;
        this.widthInput.value = width; this.heightInput.value = height;
        this.handles?.forEach((handle) => { handle.setAttribute('aria-valuenow', handle.dataset.edge === 's' ? height : width); handle.setAttribute('aria-valuemin', handle.dataset.edge === 's' ? 320 : 240); handle.setAttribute('aria-valuemax', handle.dataset.edge === 's' ? 20000 : 3840); });
        this.bar.querySelector('[data-device-label]').textContent = `${this.device[0].toUpperCase() + this.device.slice(1)} · ${width}`;
        this.builder.breakpoints?.layout();
    }
    fitScale() {
        this.stopCamera();
        const width = this.builder.breakpoints?.enabled ? this.builder.breakpoints.totalWidth() : Number(this.widthInput.value) || DEFAULTS[this.device].width;
        this.scale = Math.max(.1, Math.min(1, (this.stage.clientWidth - 96) / width));
        this.x = (this.stage.clientWidth - width * this.scale) / 2; this.y = 64; this.fitted = true; this.applyCamera();
    }
    setScale(value, point = { x: this.stage.clientWidth / 2, y: this.stage.clientHeight / 2 }) {
        if (!Number.isFinite(value)) return;
        this.stopCamera();
        const next = Math.max(.1, Math.min(4, Math.round(value * 1000) / 1000));
        const ratio = next / this.scale;
        this.x = point.x - (point.x - this.x) * ratio; this.y = point.y - (point.y - this.y) * ratio;
        this.scale = next; this.fitted = false; this.applyCamera();
    }
    applyCamera() {
        this.container.style.setProperty('--ink-preview-scale', this.scale);
        this.builder.iframeDoc.documentElement.style.setProperty('--ink-editor-canvas-scale', this.scale);
        this.container.style.setProperty('--ink-preview-x', `${this.x + (this.builder.breakpoints?.activeOffset() || 0) * this.scale}px`); this.container.style.setProperty('--ink-preview-y', `${this.y}px`);
        this.builder.breakpoints?.layout();
        this.builder.runtime?.events.emit('viewport:change', { scale: this.scale });
    }
    focusSelection() {
        this.stopCamera();
        const ids = [...(this.builder.runtime?.selection.selectedIds || [])];
        const elements = ids.map((id) => this.builder.runtime.canvas.instances.get(id)?.element).filter(Boolean);
        if (!elements.length) { this.fitScale(); return; }
        const bounds = elements.map((element) => element.getBoundingClientRect());
        const left = Math.min(...bounds.map((rect) => rect.left)), top = Math.min(...bounds.map((rect) => rect.top));
        const width = Math.max(...bounds.map((rect) => rect.right)) - left, height = Math.max(...bounds.map((rect) => rect.bottom)) - top;
        this.scale = Math.max(.1, Math.min(2, (this.stage.clientWidth - 100) / Math.max(width, 1), (this.stage.clientHeight - 160) / Math.max(height, 1)));
        this.x = (this.stage.clientWidth - width * this.scale) / 2 - (left + (this.builder.breakpoints?.activeOffset() || 0)) * this.scale;
        this.y = (this.stage.clientHeight - height * this.scale) / 2 - top * this.scale;
        this.fitted = false; this.applyCamera();
    }
    // Bring a layer into view by moving the camera. Never `scrollIntoView` in design mode: the frame
    // is as tall as the page, so the browser would scroll the workspace around it instead.
    reveal(element, { instant = false } = {}) {
        if (!element) return;
        if (this.builder.mode !== 'design') { element.scrollIntoView({ behavior: instant ? 'auto' : 'smooth', block: 'center' }); return; }
        const rect = element.getBoundingClientRect(), offset = this.builder.breakpoints?.activeOffset() || 0;
        const target = revealCamera(
            { x: this.x, y: this.y, scale: this.scale },
            { left: rect.left + offset, top: rect.top, width: rect.width, height: rect.height },
            { width: this.stage.clientWidth, height: this.stage.clientHeight },
        );
        this.moveCamera(target.x, target.y, { instant });
    }
    moveCamera(x, y, { instant = false } = {}) {
        this.stopCamera();
        if (Math.abs(x - this.x) + Math.abs(y - this.y) < 1) return;
        this.fitted = false;
        if (instant || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { this.x = x; this.y = y; this.applyCamera(); return; }
        const fromX = this.x, fromY = this.y, start = performance.now(), duration = 420;
        const step = (now) => {
            const t = Math.min(1, Math.max(0, (now - start) / duration)), eased = 1 - (1 - t) ** 3;
            this.x = fromX + (x - fromX) * eased; this.y = fromY + (y - fromY) * eased; this.applyCamera();
            this.cameraFrame = t < 1 ? requestAnimationFrame(step) : null;
        };
        this.cameraFrame = requestAnimationFrame(step);
    }
    stopCamera() { if (this.cameraFrame) cancelAnimationFrame(this.cameraFrame); this.cameraFrame = null; }
    // The author took the camera: end any travel, and let followers (the AI) leave it alone a while.
    userMovedCamera() { this.stopCamera(); this.userMovedAt = Date.now(); }
    get userIsLooking() { return Date.now() - (this.userMovedAt || 0) < 4000; }
    setPanMode(enabled) { this.panSurface.hidden = !enabled; this.panEnabled = enabled; }
    startPan(event) {
        // The camera may own the canvas, but never gestures that start on editor controls.
        if (event.target.closest?.('.ink-canvas-toolbar,.ink-v2-responsive-bar,.ink-v2-viewport-handle,.ink-canvas-chrome,button,input,select,textarea')) return;
        // Preview scrolls natively, so dragging the background would move the frame around inside a
        // scrollable stage instead of scrolling the page. Design pans; the pan tool still works.
        if (this.builder.mode !== 'design' && !this.panEnabled) return;
        if (event.button !== 1 && !(event.button === 0 && (this.panEnabled || event.target === this.stage))) return;
        event.preventDefault();
        this.userMovedCamera();
        const x = this.x, y = this.y, startX = event.clientX, startY = event.clientY;
        const wasEnabled = this.panEnabled; this.panSurface.hidden = false; this.panSurface.classList.add('is-panning');
        this.panSurface.setPointerCapture(event.pointerId);
        const move = (pointer) => { this.x = x + pointer.clientX - startX; this.y = y + pointer.clientY - startY; this.fitted = false; this.applyCamera(); };
        const stop = () => {
            if (Math.abs(this.x - x) + Math.abs(this.y - y) < 3 && !wasEnabled) this.builder.runtime.selection.clear();
            this.panSurface.removeEventListener('pointermove', move); this.panSurface.removeEventListener('pointerup', stop); this.panSurface.removeEventListener('pointercancel', stop);
            this.panSurface.classList.remove('is-panning'); this.panSurface.hidden = !this.panEnabled;
        };
        this.panSurface.addEventListener('pointermove', move); this.panSurface.addEventListener('pointerup', stop); this.panSurface.addEventListener('pointercancel', stop);
    }
    onWheel(event, inFrame = false, frame = this.builder.iframe) {
        if (this.builder.mode !== 'design' || (!inFrame && (editable(event.target) || event.target.closest('.ink-canvas-toolbar,.ink-v2-responsive-bar')))) return;
        // Design frames are artwork: wheel pans the workspace, never the page interior.
        // Preview leaves native page scrolling and interactions to the browser.
        event.preventDefault(); this.userMovedCamera();
        if (event.ctrlKey || event.metaKey) {
            const stageRect = this.stage.getBoundingClientRect(), frameRect = frame.getBoundingClientRect();
            const x = inFrame ? frameRect.left - stageRect.left + event.clientX * this.scale : event.clientX - stageRect.left;
            const y = inFrame ? frameRect.top - stageRect.top + event.clientY * this.scale : event.clientY - stageRect.top;
            this.setScale(this.scale * Math.exp(-event.deltaY * .008), { x, y });
        } else { this.x -= event.deltaX; this.y -= event.deltaY; this.fitted = false; this.applyCamera(); }
    }
    startResize(event, edge) {
        event.preventDefault(); event.stopPropagation();
        const startX = event.clientX, startY = event.clientY, width = Number(this.widthInput.value), height = Number(this.heightInput.value), scale = this.scale, startCameraX = this.x;
        const handle = event.currentTarget; handle.setPointerCapture(event.pointerId);
        const move = (pointer) => {
            const dx = (pointer.clientX - startX) / scale, dy = (pointer.clientY - startY) / scale;
            this.setSize(edge === 'e' ? width + dx : edge === 'w' ? width - dx : width, edge === 's' ? height + dy : height, { manual: edge === 's' });
            if (edge === 'w') this.x = startCameraX + (width - Number(this.widthInput.value)) * scale;
            this.fitted = false; this.applyCamera();
        };
        const stop = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', stop); handle.removeEventListener('pointercancel', stop); };
        handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', stop); handle.addEventListener('pointercancel', stop);
    }
}
