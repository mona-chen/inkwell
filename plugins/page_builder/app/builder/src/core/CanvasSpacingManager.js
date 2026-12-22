// Spacing you can see and drag, and distances you can read, on the canvas itself.
//
// Padding: with one layer selected and the pointer over it, its padding shows as tinted bands
// inside its edges. Drag a band to change that side; hold Shift to change all four sides, or
// Option to change the opposite pair with it. Gap: between the children of a stack or grid, the
// gap shows as a band you drag to widen or narrow it. Both are Framer's stack handles.
//
// Measure: hold Option with a layer selected and point at any other layer to read the distances
// between them (or from the layer to the inside of its container), as in Figma and Framer.
//
// Everything here lives in one editor-only layer of fixed-position boxes in the canvas document,
// redrawn on the next frame after anything that can move them. A drag previews with inline styles
// and commits once, as one undoable style change, on release.

const SIDES = ['top', 'right', 'bottom', 'left'];
const OPPOSITE = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
const px = (value) => Math.max(0, Math.round(value));
const num = (value) => (value === 'normal' ? 0 : Number.parseFloat(value) || 0);

export default class CanvasSpacingManager {
    constructor({ runtime, canvas } = {}) {
        this.runtime = runtime;
        this.canvas = canvas;
        this.doc = canvas.ownerDocument;
        this.view = this.doc.defaultView;
        this.layer = null;
        this.measureLayer = null;
        this.drag = null;
        this.frame = 0;
        this.inside = false;
        this.unsubs = [];
    }

    mount() {
        this.layer = this.box('ink-spacing-layer', this.doc.body);
        this.measureLayer = this.box('ink-measure-layer', this.doc.body);
        const schedule = () => this.schedule();
        ['selection:change', 'document:update', 'document:move', 'document:insert', 'document:remove', 'document:replace', 'responsive:change']
            .forEach((name) => { const off = this.runtime.events.on(name, schedule); if (typeof off === 'function') this.unsubs.push(off); });
        const listen = (target, type, handler, options) => { target.addEventListener(type, handler, options); this.unsubs.push(() => target.removeEventListener(type, handler, options)); };
        listen(this.view, 'scroll', schedule, true);
        listen(this.view, 'resize', schedule);
        // Window capture runs before the document's own capture listeners, so a press on a band
        // never reaches the marquee, the move drag or the selection.
        listen(this.view, 'pointerdown', (event) => this.onPointerDown(event), true);
        listen(this.doc, 'pointermove', (event) => this.onPointerMove(event), true);
        listen(this.doc, 'pointerleave', () => { this.setInside(false); this.clearMeasure(); }, true);
        const keys = (event) => { if (event.key === 'Alt' && event.type === 'keyup') this.clearMeasure(); };
        listen(this.doc, 'keyup', keys, true);
        const parentDoc = this.view.parent?.document;
        if (parentDoc && parentDoc !== this.doc) listen(parentDoc, 'keyup', keys, true);
        this.schedule();
        return this;
    }

    destroy() {
        this.finishDrag(false);
        this.unsubs.forEach((off) => off());
        this.unsubs = [];
        this.layer?.remove(); this.measureLayer?.remove();
    }

    box(className, parent) {
        const element = this.doc.createElement('div');
        element.className = className;
        element.dataset.inkEditorOnly = '';
        parent.appendChild(element);
        return element;
    }

    place(element, rect) {
        element.style.left = `${rect.left}px`; element.style.top = `${rect.top}px`;
        element.style.width = `${Math.max(0, rect.width)}px`; element.style.height = `${Math.max(0, rect.height)}px`;
        return element;
    }

    schedule() {
        if (this.frame) return;
        this.frame = this.view.requestAnimationFrame(() => { this.frame = 0; this.render(); });
    }

    designing() {
        const body = this.doc.body.classList;
        return body.contains('ink-builder-design') && !['ink-is-resizing', 'ink-is-position-dragging', 'ink-is-rotating', 'ink-is-drawing-frame'].some((name) => body.contains(name));
    }

    target() {
        const ids = [...(this.runtime.selection.selectedIds || [])];
        if (ids.length !== 1) return null;
        const node = this.runtime.document.get(ids[0]);
        const element = this.runtime.canvas.instances.get(ids[0])?.element;
        if (!node || !element || !element.isConnected || node.settings.locked) return null;
        return { node, element };
    }

    // The children that take part in the layer's layout: rendered layers, not editor chrome.
    layoutChildren(element) {
        return [...element.children].filter((child) => child.dataset?.inkElementId && child.getClientRects().length);
    }

    render() {
        this.layer.replaceChildren();
        const target = this.designing() ? this.target() : null;
        this.current = target;
        if (!target) { this.layer.classList.remove('is-visible'); return; }
        const { node, element } = target;
        const style = this.view.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        const border = Object.fromEntries(SIDES.map((side) => [side, num(style[`border${side[0].toUpperCase()}${side.slice(1)}Width`])]));
        const pad = Object.fromEntries(SIDES.map((side) => [side, num(style[`padding${side[0].toUpperCase()}${side.slice(1)}`])]));
        const inner = { left: rect.left + border.left, top: rect.top + border.top, right: rect.right - border.right, bottom: rect.bottom - border.bottom };
        const container = element.dataset.inkKind !== 'widget';
        const content = { left: inner.left + pad.left, right: inner.right - pad.right, top: inner.top + pad.top, bottom: inner.bottom - pad.bottom };
        // A side with no padding still gets a grab strip just inside the edge, so padding can be
        // pulled out of nothing, as in Framer. Its thickness follows the canvas zoom.
        const scale = Number.parseFloat(this.view.getComputedStyle(this.doc.body).getPropertyValue('--ink-editor-canvas-scale')) || 1;
        const grab = 6 / scale;
        const thick = (value) => (container ? Math.max(value, grab) : value);
        const bands = {
            top: { left: inner.left, top: inner.top, width: inner.right - inner.left, height: thick(pad.top) },
            bottom: { left: inner.left, top: inner.bottom - thick(pad.bottom), width: inner.right - inner.left, height: thick(pad.bottom) },
            left: { left: inner.left, top: inner.top + thick(pad.top), width: thick(pad.left), height: inner.bottom - inner.top - thick(pad.top) - thick(pad.bottom) },
            right: { left: inner.right - thick(pad.right), top: inner.top + thick(pad.top), width: thick(pad.right), height: inner.bottom - inner.top - thick(pad.top) - thick(pad.bottom) },
        };
        SIDES.forEach((side) => {
            if (!container && !pad[side]) return;
            if (rect.width < 24 || rect.height < 24) return;
            const band = this.place(this.box(`ink-spacing-band is-padding is-${side}${pad[side] ? '' : ' is-empty'}`, this.layer), bands[side]);
            band.dataset.inkSpacing = 'padding'; band.dataset.side = side;
            const grip = this.box('ink-spacing-grip', band);
            grip.textContent = String(px(pad[side]));
        });
        const display = style.display;
        if (/flex|grid/.test(display)) {
            const children = this.layoutChildren(element);
            const columnGap = num(style.columnGap); const rowGap = num(style.rowGap);
            const seen = new Set();
            for (let index = 1; index < children.length; index += 1) {
                const a = children[index - 1].getBoundingClientRect(); const b = children[index].getBoundingClientRect();
                const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
                let gap = null;
                if (b.left >= a.right - 1 && overlapY > 0) gap = { axis: 'column', rect: { left: a.right, top: Math.max(a.top, b.top), width: b.left - a.right, height: overlapY }, value: columnGap };
                // A row gap belongs to the whole row, so it spans the content box.
                else if (b.top >= a.bottom - 1) gap = { axis: 'row', rect: { left: /grid/.test(display) ? content.left : (overlapX > 0 ? Math.max(a.left, b.left) : a.left), top: a.bottom, width: /grid/.test(display) ? content.right - content.left : (overlapX > 0 ? overlapX : a.width), height: b.top - a.bottom }, value: rowGap };
                if (!gap || (gap.rect.width < 1 && gap.rect.height < 1)) continue;
                const key = `${gap.axis}:${Math.round(gap.rect.left)}:${Math.round(gap.rect.top)}`;
                if (seen.has(key)) continue; seen.add(key);
                // An empty gap still gets a grab strip, centred on the seam.
                if (gap.axis === 'column' && gap.rect.width < 6) { gap.rect.left -= (6 - gap.rect.width) / 2; gap.rect.width = 6; }
                if (gap.axis === 'row' && gap.rect.height < 6) { gap.rect.top -= (6 - gap.rect.height) / 2; gap.rect.height = 6; }
                const band = this.place(this.box(`ink-spacing-band is-gap is-${gap.axis}`, this.layer), gap.rect);
                band.dataset.inkSpacing = 'gap'; band.dataset.axis = gap.axis;
                const grip = this.box('ink-spacing-grip', band);
                grip.textContent = String(px(gap.value));
            }
        }
        this.layer.classList.toggle('is-visible', this.inside || !!this.drag);
        this.layer.classList.toggle('is-dragging', !!this.drag);
        if (this.drag) this.layer.querySelectorAll('.ink-spacing-band').forEach((band) => band.classList.toggle('is-active', this.matchesDrag(band)));
    }

    matchesDrag(band) {
        const drag = this.drag;
        if (!drag) return false;
        if (drag.kind === 'gap') return band.dataset.inkSpacing === 'gap' && band.dataset.axis === drag.axis;
        return band.dataset.inkSpacing === 'padding' && (drag.sides || [drag.side]).includes(band.dataset.side);
    }

    setInside(inside) {
        if (this.inside === inside) return;
        this.inside = inside;
        this.layer.classList.toggle('is-visible', inside || !!this.drag);
    }

    onPointerMove(event) {
        if (this.drag) return;
        const target = this.current;
        if (!target || !this.designing()) { this.setInside(false); this.clearMeasure(); return; }
        const rect = target.element.getBoundingClientRect();
        this.setInside(event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom);
        if (event.altKey) {
            const over = event.target.closest?.('[data-ink-element-id]');
            if (over && over !== target.element) this.measure(target.element, over);
            else this.clearMeasure();
        } else this.clearMeasure();
    }

    // ---------------------------------------------------------------------------- dragging
    onPointerDown(event) {
        const band = event.target.closest?.('.ink-spacing-band');
        if (!band || event.button !== 0 || !this.current || !this.designing()) return;
        event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
        const { node, element } = this.current;
        const style = this.view.getComputedStyle(element);
        this.drag = {
            id: node.id, element, kind: band.dataset.inkSpacing, side: band.dataset.side, axis: band.dataset.axis,
            startX: event.clientX, startY: event.clientY, moved: false,
            device: this.runtime.responsive.device || 'desktop',
            basePad: Object.fromEntries(SIDES.map((side) => [side, num(style[`padding${side[0].toUpperCase()}${side.slice(1)}`])])),
            baseGap: { row: num(style.rowGap), column: num(style.columnGap) },
        };
        this.drag.pad = { ...this.drag.basePad }; this.drag.gap = { ...this.drag.baseGap };
        const move = (pointer) => this.onDragMove(pointer);
        const up = () => this.finishDrag(true);
        const key = (keyEvent) => { if (keyEvent.key === 'Escape') this.finishDrag(false); };
        this.drag.listeners = { move, up, key };
        this.view.addEventListener('pointermove', move, true);
        this.view.addEventListener('pointerup', up, true);
        this.view.addEventListener('pointercancel', up, true);
        this.view.addEventListener('keydown', key, true);
        this.doc.body.classList.add('ink-is-spacing');
        this.ensureTooltip();
        this.render();
    }

    onDragMove(event) {
        const drag = this.drag;
        if (!drag) return;
        event.preventDefault(); event.stopPropagation();
        const dx = event.clientX - drag.startX; const dy = event.clientY - drag.startY;
        if (!drag.moved && Math.hypot(dx, dy) < 2) return;
        drag.moved = true;
        // Hold Cmd/Ctrl for steps of 8, the usual spacing scale.
        const step = (value) => (event.metaKey || event.ctrlKey ? Math.round(value / 8) * 8 : Math.round(value));
        let label;
        if (drag.kind === 'padding') {
            const delta = { top: dy, bottom: -dy, left: dx, right: -dx }[drag.side];
            const value = Math.max(0, step(drag.basePad[drag.side] + delta));
            drag.sides = event.shiftKey ? SIDES : event.altKey ? [drag.side, OPPOSITE[drag.side]] : [drag.side];
            drag.pad = { ...drag.basePad };
            drag.sides.forEach((side) => { drag.pad[side] = value; });
            SIDES.forEach((side) => drag.element.style.setProperty(`padding-${side}`, `${drag.pad[side]}px`));
            label = `${event.shiftKey ? 'Padding' : event.altKey ? (/top|bottom/.test(drag.side) ? 'Padding Y' : 'Padding X') : `Padding ${drag.side}`} ${value}`;
        } else {
            const delta = drag.axis === 'column' ? dx : dy;
            const value = Math.max(0, step(drag.baseGap[drag.axis] + delta));
            drag.gap = { ...drag.baseGap, [drag.axis]: value };
            drag.element.style.setProperty(drag.axis === 'column' ? 'column-gap' : 'row-gap', `${value}px`);
            label = `Gap ${value}`;
        }
        this.tooltip.textContent = label;
        this.tooltip.style.left = `${event.clientX}px`; this.tooltip.style.top = `${event.clientY}px`;
        this.tooltip.hidden = false;
        this.render();
    }

    finishDrag(commit) {
        const drag = this.drag;
        if (!drag) return;
        const { move, up, key } = drag.listeners;
        this.view.removeEventListener('pointermove', move, true);
        this.view.removeEventListener('pointerup', up, true);
        this.view.removeEventListener('pointercancel', up, true);
        this.view.removeEventListener('keydown', key, true);
        this.doc.body.classList.remove('ink-is-spacing');
        if (this.tooltip) this.tooltip.hidden = true;
        this.drag = null;
        ['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'column-gap', 'row-gap'].forEach((property) => drag.element.style.removeProperty(property));
        if (commit && drag.moved) {
            const patch = drag.kind === 'padding'
                ? { padding: { ...Object.fromEntries(SIDES.map((side) => [side, drag.pad[side]])), unit: 'px' } }
                : { gap: { row: drag.gap.row, column: drag.gap.column, unit: 'px' } };
            this.runtime.update(drag.id, { styles: { [drag.device]: { base: patch } } }, drag.kind === 'padding' ? 'Change padding' : 'Change gap');
        }
        this.schedule();
    }

    ensureTooltip() {
        if (this.tooltip) return;
        this.tooltip = this.box('ink-spacing-tooltip', this.doc.body);
        this.tooltip.hidden = true;
    }

    // ---------------------------------------------------------------------------- measuring
    clearMeasure() {
        if (this.measureLayer?.childElementCount) this.measureLayer.replaceChildren();
    }

    measure(fromElement, toElement) {
        this.clearMeasure();
        const a = fromElement.getBoundingClientRect(); const b = toElement.getBoundingClientRect();
        const outline = this.place(this.box('ink-measure-target', this.measureLayer), { left: b.left, top: b.top, width: b.width, height: b.height });
        outline.dataset.inkEditorOnly = '';
        const line = (orientation, start, end, cross) => {
            const length = end - start;
            if (length < 1) return;
            const marker = this.box(`ink-measure-line is-${orientation}`, this.measureLayer);
            if (orientation === 'horizontal') this.place(marker, { left: start, top: cross, width: length, height: 0 });
            else this.place(marker, { left: cross, top: start, width: 0, height: length });
            const label = this.box('ink-measure-label', marker); label.textContent = String(Math.round(length));
        };
        const contains = (outer, innerRect) => outer.left <= innerRect.left && outer.right >= innerRect.right && outer.top <= innerRect.top && outer.bottom >= innerRect.bottom;
        const midY = (Math.max(a.top, b.top) + Math.min(a.bottom, b.bottom)) / 2;
        const midX = (Math.max(a.left, b.left) + Math.min(a.right, b.right)) / 2;
        if (contains(b, a) || contains(a, b)) {
            const [outer, innerRect] = contains(b, a) ? [b, a] : [a, b];
            const cy = innerRect.top + innerRect.height / 2; const cx = innerRect.left + innerRect.width / 2;
            line('horizontal', outer.left, innerRect.left, cy); line('horizontal', innerRect.right, outer.right, cy);
            line('vertical', outer.top, innerRect.top, cx); line('vertical', innerRect.bottom, outer.bottom, cx);
            return;
        }
        const crossY = Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) ? midY : a.top + a.height / 2;
        const crossX = Math.min(a.right, b.right) > Math.max(a.left, b.left) ? midX : a.left + a.width / 2;
        if (b.left >= a.right) line('horizontal', a.right, b.left, crossY);
        else if (a.left >= b.right) line('horizontal', b.right, a.left, crossY);
        if (b.top >= a.bottom) line('vertical', a.bottom, b.top, crossX);
        else if (a.top >= b.bottom) line('vertical', b.bottom, a.top, crossX);
    }
}
