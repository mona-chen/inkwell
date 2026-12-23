import { bendSegment, boundsOf, isSmooth, makeCorner, makeSmooth, mapModel, nearestOn, parsePath, pathData, reverse, splitSegment } from './vectorPath.js';
import { canConvert, convert, placedShape, through } from './vectorLayers.js';
import { keyOf } from './editorCommands.js';

// The pen, and editing a shape's points. Everything is drawn on one layer above the canvas in canvas
// coordinates; the document changes only when a gesture ends, as one undo step.
const NS = 'http://www.w3.org/2000/svg';
const key = (sub, index) => `${sub}:${index}`;
const mirror = (p, handle) => ({ x: 2 * p.x - handle.x, y: 2 * p.y - handle.y });
const reach = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const snapAngle = (from, to) => { const angle = Math.round(Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI / 4)) * Math.PI / 4, size = reach(from, to); return { x: from.x + Math.cos(angle) * size, y: from.y + Math.sin(angle) * size }; };
const cssAngle = (value) => { const number = parseFloat(value) || 0; return /turn/.test(value) ? number * Math.PI * 2 : /rad/.test(value) ? number : number * Math.PI / 180; };

export default class VectorEditor {
    constructor(builder) { this.builder = builder; this.runtime = builder.runtime; this.active = false; this.selected = new Set(); this.model = []; }

    get doc() { return this.builder.iframeDoc; }
    get unit() { return 1 / (this.builder.viewport.scale || 1); }
    get node() { return this.id && this.runtime.document.get(this.id); }
    get path() { return this.runtime.canvas.instances.get(this.id)?.element.querySelector('.ink-el-vector-path'); }

    mount() {
        this.abort = new AbortController(); const { signal } = this.abort; const view = this.doc.defaultView;
        // On the window, ahead of selecting, dragging and marquee: while a shape is open they all wait.
        const listen = (target, name, run) => target.addEventListener(name, run, { capture: true, signal });
        listen(view, 'pointerdown', (event) => this.onDown(event));
        listen(view, 'pointermove', (event) => this.onMove(event));
        ['pointerup', 'pointercancel'].forEach((name) => listen(view, name, (event) => this.onUp(event)));
        ['mousedown', 'click', 'dblclick', 'dragstart'].forEach((name) => listen(view, name, (event) => this.onOther(event, name)));
        [view, window].forEach((target) => listen(target, 'keydown', (event) => this.onKey(event)));
        const { events } = this.runtime;
        this.offs = [
            events.on('history:change', () => { if (this.active && this.id && !this.saving) this.reload(); }),
            events.on('selection:change', ({ id }) => { if (this.active && this.id && id !== this.id && !this.saving) this.exit(); }),
            events.on('editor:mode', () => this.exit()), events.on('responsive:change', () => this.exit()),
            events.on('viewport:change', () => this.draw()),
        ];
        this.buildBar(); return this;
    }
    destroy() { this.exit(); this.abort?.abort(); this.offs?.forEach((off) => off()); this.bar?.remove(); }

    buildBar() {
        this.bar = document.createElement('div'); this.bar.className = 'ink-vector-bar'; this.bar.hidden = true; this.bar.setAttribute('role', 'toolbar'); this.bar.setAttribute('aria-label', 'Shape editing');
        const button = (name, label, run, title = label) => { const el = document.createElement('button'); el.type = 'button'; el.dataset.act = name; el.textContent = label; el.title = title; el.addEventListener('click', run); this.bar.appendChild(el); return el; };
        this.buttons = {
            edit: button('edit', 'Move', () => this.setTool('edit'), 'Move points (V)'), pen: button('pen', 'Pen', () => this.setTool('pen'), 'Add to this shape (P)'),
            corner: button('corner', 'Corner', () => this.shapePoints(makeCorner, 'Make corner'), 'Sharp corner'), smooth: button('smooth', 'Curve', () => this.shapePoints(makeSmooth, 'Make curve'), 'Smooth curve'),
            close: button('close', 'Close', () => this.toggleClosed()), remove: button('remove', 'Delete', () => this.removeSelected(), 'Delete points (⌫)'),
        };
        this.hint = document.createElement('span'); this.hint.setAttribute('aria-live', 'polite'); this.bar.appendChild(this.hint);
        this.buttons.done = button('done', 'Done', () => this.finish(), 'Done (Esc)');
        this.builder.viewport.stage.appendChild(this.bar);
    }

    // ---- opening and closing

    pen() { if (this.builder.mode !== 'design') return; if (this.active && this.id) return this.setTool('pen'); this.exit(); this.runtime.selection.clear(); this.start(null, 'pen'); }

    // Any layer that can be a shape opens; rectangles, ovals and SVGs turn into one first.
    edit(id) {
        let node = this.runtime.document.get(id); if (!node || node.settings.locked || this.builder.mode !== 'design') return false;
        if (node.type !== 'vector') {
            if (!canConvert(this.runtime, node)) return false;
            const made = convert(this.runtime, id); if (made?.problem) { this.say(made.problem); return true; }
            if (made?.type !== 'vector') return true; // An SVG of several shapes: pick one inside.
            node = made;
        }
        this.exit(); this.runtime.selection.select(node.id); this.start(node.id, 'edit'); return true;
    }
    say(message) { clearTimeout(this.sayTimer); this.bar.hidden = false; this.bar.classList.add('is-message'); this.hint.textContent = message; this.sayTimer = setTimeout(() => { this.bar.classList.remove('is-message'); if (!this.active) this.bar.hidden = true; else this.renderBar(); }, 4000); }

    start(id, tool) {
        this.active = true; this.id = id; this.tool = tool; this.current = null; this.selected.clear(); this.model = []; this.host = null; this.parentId = null; this.drag = null; this.pointer = null;
        this.layer = this.doc.createElementNS(NS, 'svg'); this.layer.setAttribute('class', 'ink-vector-layer'); this.layer.dataset.inkEditorOnly = '';
        this.doc.body.appendChild(this.layer); this.doc.body.classList.add('ink-is-vector-editing');
        this.reload();
    }
    exit() {
        if (!this.active) return; this.active = false; this.layer?.remove(); this.layer = null; this.doc?.body?.classList.remove('ink-is-vector-editing');
        const path = this.id && this.path; if (path) path.setAttribute('d', this.node?.settings.d || ''); this.id = null; this.bar.hidden = true;
    }
    setTool(tool) { if (this.current !== null) this.endLine(); if (!this.active) return; this.tool = tool; this.selected.clear(); this.draw(); }
    // Escape, Return and Done: finish the line, then the shape.
    finish() { if (this.current !== null) { this.endLine(); return; } if (this.id && this.tool === 'pen') { this.setTool('edit'); return; } this.exit(); }

    reload() {
        if (this.id) {
            const path = this.path; if (!path || this.node?.type !== 'vector') { this.exit(); return; }
            this.model = mapModel(parsePath(this.node.settings.d), through(path.getScreenCTM())); this.current = null;
            this.selected.forEach((name) => { const [sub, index] = name.split(':'); if (!this.model[sub]?.points[index]) this.selected.delete(name); });
        }
        this.draw();
    }

    // ---- writing to the page

    save(label) {
        this.model = this.model.filter((sub) => sub.points.length > 1);
        if (!this.id) return this.create();
        const { node, path } = this, svg = path.ownerSVGElement, root = svg.parentElement;
        if (!this.model.length) { const id = this.id; this.exit(); this.runtime.removeMany([id]); return undefined; }
        const local = mapModel(this.model, through(path.getScreenCTM().inverse())); const base = node.styles.desktop?.base || {};
        let settings = { d: pathData(local) }; const styles = {};
        const record = (name) => { const value = base[name]; return value && typeof value === 'object' && ['px', '%'].includes(value.unit || 'px') ? value : null; };
        const box = boundsOf(local), view = svg.viewBox.baseVal, sx = svg.clientWidth / view.width, sy = svg.clientHeight / view.height;
        // The layer's box follows the drawing. On tablet and phone only the line itself changes, so
        // the desktop size stays right.
        if (this.runtime.responsive.device === 'desktop' && record('width') && record('height') && sx && sy) {
            const vw = Math.max(box.width, 1 / sx), vh = Math.max(box.height, 1 / sy), n = (value) => Number(value.toFixed(3));
            settings = { d: pathData(mapModel(local, (p) => ({ x: p.x - box.x, y: p.y - box.y }))), viewBox: `0 0 ${n(vw)} ${n(vh)}` };
            const parent = root.offsetParent, across = parent?.clientWidth || 1, down = parent?.clientHeight || 1;
            const write = (name, value, of) => { const old = record(name); return old.unit === '%' ? { ...old, size: Number((value / of * 100).toFixed(3)) } : { ...old, size: Number(value.toFixed(2)), unit: 'px' }; };
            const width = vw * sx, height = vh * sy, oldWidth = svg.clientWidth, oldHeight = svg.clientHeight, next = { width: write('width', width, across), height: write('height', height, down) };
            if (record('left') && record('top')) { // Rotation turns around the middle, and the middle has moved.
                const turn = cssAngle(this.doc.defaultView.getComputedStyle(root).rotate), dx = (box.x - view.x) * sx + width / 2 - oldWidth / 2, dy = (box.y - view.y) * sy + height / 2 - oldHeight / 2;
                next.left = write('left', root.offsetLeft + oldWidth / 2 + dx * Math.cos(turn) - dy * Math.sin(turn) - width / 2, across);
                next.top = write('top', root.offsetTop + oldHeight / 2 + dx * Math.sin(turn) + dy * Math.cos(turn) - height / 2, down);
            }
            styles.desktop = { base: next };
            ['tablet', 'mobile'].forEach((device) => { const own = node.styles[device]?.base || {}; const scaled = {}; [['width', width / oldWidth], ['height', height / oldHeight]].forEach(([name, by]) => { if (Number.isFinite(own[name]?.size)) scaled[name] = { ...own[name], size: Number((own[name].size * by).toFixed(2)) }; }); if (Object.keys(scaled).length) styles[device] = { base: scaled }; });
        }
        this.saving = true;
        try { this.runtime.update(this.id, { settings, ...(Object.keys(styles).length ? { styles } : {}) }, label); } finally { this.saving = false; }
        this.reload(); return undefined;
    }

    create() {
        if (!this.model.length || !this.host) { this.exit(); return undefined; }
        const { settings, base } = placedShape(this.host, this.model), closed = this.model.some((sub) => sub.closed), parentId = this.parentId;
        this.exit();
        const node = this.runtime.insert('vector', { parentId }, { settings: { ...settings, paint: closed ? 'solid' : 'none' }, styles: { desktop: { base: { ...base, ...(closed ? { fill: '#d9d9d9' } : { stroke: 'currentColor', 'stroke-width': { size: 2, unit: 'px' }, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }) } } } });
        this.runtime.selection.select(node.id); return node;
    }

    // ---- pointer

    at(event) { return { x: event.clientX, y: event.clientY }; }
    points() { return this.model.flatMap((sub, s) => sub.points.map((p, i) => ({ p, s, i, sub }))); }
    hitPoint(at) { const by = 8 * this.unit; return this.points().map((item) => ({ ...item, distance: reach(item.p, at) })).filter((item) => item.distance <= by).sort((a, b) => a.distance - b.distance)[0]; }
    // Handles show for the chosen points and the ones next to them.
    handles() {
        if (this.tool === 'pen') { const sub = this.model[this.current]; return sub ? [{ p: sub.points.at(-1), s: this.current, i: sub.points.length - 1 }].flatMap(({ p, s, i }) => ['in', 'out'].filter((side) => p[side]).map((side) => ({ p, s, i, side }))) : []; }
        return this.points().filter(({ s, i, sub }) => { const n = sub.points.length, near = [i, sub.closed ? (i + 1) % n : i + 1, sub.closed ? (i + n - 1) % n : i - 1]; return near.some((index) => this.selected.has(key(s, index))); }).flatMap(({ p, s, i }) => ['in', 'out'].filter((side) => p[side]).map((side) => ({ p, s, i, side })));
    }
    hitHandle(at) { const by = 7 * this.unit; return this.handles().find(({ p, side }) => reach(p[side], at) <= by); }

    onOther(event, name) {
        if (!this.active) {
            if (name !== 'dblclick' || this.builder.mode !== 'design') return;
            const id = event.target.closest?.('.ink-el-vector')?.dataset.inkElementId; if (id && this.edit(id)) { event.preventDefault(); event.stopImmediatePropagation(); }
            return;
        }
        event.preventDefault(); event.stopImmediatePropagation();
    }

    onDown(event) {
        if (!this.active || event.button !== 0 || this.builder.studio.spaceHeld) return;
        event.preventDefault(); event.stopImmediatePropagation(); this.doc.defaultView.focus();
        const at = this.at(event); this.from = at; this.moved = false;
        if (this.tool === 'pen') this.penDown(at, event); else this.editDown(at, event);
        this.draw();
    }

    penDown(at, event) {
        if (!this.id && !this.host) { // The first click decides which frame the shape belongs to.
            this.layer.style.display = 'none'; const parent = this.builder.runtime.dragDrop.resolveFrameDrawParent(event); this.layer.style.display = '';
            this.host = parent.childHost || parent.element; this.parentId = parent.node.id === this.runtime.document.data.id || parent.element === this.runtime.canvas.root ? null : parent.node.id;
        }
        const hit = this.hitPoint(at), sub = this.current === null ? null : this.model[this.current];
        if (sub && hit?.s === this.current && hit.i === 0 && sub.points.length > 1) {
            sub.closed = true; const first = sub.points[0];
            this.drag = { move: (to) => { first.in = mirror(first, to); }, end: () => this.endLine() }; return;
        }
        if (!sub && hit && !hit.sub.closed && (hit.i === 0 || hit.i === hit.sub.points.length - 1)) { if (hit.i === 0) reverse(hit.sub); this.current = hit.s; return; }
        if (!sub && this.id) { const on = nearestOn(this.model, at); if (on && on.distance <= 6 * this.unit) { splitSegment(this.model[on.sub], on.index, on.t); this.save('Add point'); return; } }
        const last = sub?.points.at(-1), place = event.shiftKey && last ? snapAngle(last, at) : this.align(at); const p = { ...place, in: null, out: null };
        if (sub) sub.points.push(p); else { this.model.push({ closed: false, points: [p] }); this.current = this.model.length - 1; }
        this.drag = { move: (to, e) => { p.out = e.shiftKey ? snapAngle(p, to) : to; if (!e.altKey) p.in = mirror(p, p.out); }, end: () => {} };
    }

    editDown(at, event) {
        const handle = this.hitHandle(at);
        if (handle) {
            const { p, side } = handle, other = side === 'in' ? 'out' : 'in', together = isSmooth(p), size = p[other] && reach(p, p[other]);
            this.drag = { move: (to, e) => { p[side] = e.shiftKey ? snapAngle(p, to) : to; if (together && !e.altKey && size) { const span = reach(p, p[side]) || 1; p[other] = { x: p.x + (p.x - p[side].x) / span * size, y: p.y + (p.y - p[side].y) / span * size }; } }, end: (moved) => moved && this.save('Bend curve') }; return;
        }
        const hit = this.hitPoint(at);
        if (hit) {
            const name = key(hit.s, hit.i), again = this.lastHit?.name === name && event.timeStamp - this.lastHit.time < 350; this.lastHit = { name, time: event.timeStamp };
            if (again || event.metaKey || event.ctrlKey) { this.selected = new Set([name]); (hit.p.in || hit.p.out ? makeCorner : makeSmooth)(hit.sub, hit.i); this.drag = { move() {}, end: () => this.save('Change point') }; return; }
            if (event.altKey) { this.selected = new Set([name]); const { p } = hit; this.drag = { move: (to) => { p.out = to; p.in = mirror(p, to); }, end: (moved) => moved && this.save('Bend curve') }; return; }
            const had = this.selected.has(name); if (event.shiftKey) { if (had) this.selected.delete(name); else this.selected.add(name); } else if (!had) this.selected = new Set([name]);
            const start = structuredClone(this.model);
            this.drag = { move: (to, e) => { let place = e.shiftKey ? snapAngle(this.from, to) : to; if (!e.shiftKey) { const goal = this.align({ x: hit.p0.x + to.x - this.from.x, y: hit.p0.y + to.y - this.from.y }); place = { x: goal.x - hit.p0.x + this.from.x, y: goal.y - hit.p0.y + this.from.y }; } this.shift(start, place.x - this.from.x, place.y - this.from.y); }, end: (moved) => { if (moved) this.save('Move points'); else if (had && !event.shiftKey) this.selected = new Set([name]); } };
            hit.p0 = { x: hit.p.x, y: hit.p.y }; return;
        }
        const on = nearestOn(this.model, at);
        if (on && on.distance <= 6 * this.unit) {
            const sub = this.model[on.sub], before = structuredClone(sub.points);
            this.drag = { move: (to) => { sub.points = structuredClone(before); bendSegment(sub, on.index, on.t, { x: to.x - this.from.x, y: to.y - this.from.y }); }, end: (moved) => { if (moved) { this.save('Bend curve'); return; } const index = splitSegment(sub, on.index, on.t); this.selected = new Set([key(on.sub, index)]); this.save('Add point'); } }; return;
        }
        const kept = event.shiftKey ? new Set(this.selected) : new Set(), empty = !this.selected.size;
        this.drag = {
            move: (to) => { this.box = { x: Math.min(this.from.x, to.x), y: Math.min(this.from.y, to.y), width: Math.abs(to.x - this.from.x), height: Math.abs(to.y - this.from.y) }; const { x, y, width, height } = this.box; this.selected = new Set(kept); this.points().forEach(({ p, s, i }) => { if (p.x >= x && p.x <= x + width && p.y >= y && p.y <= y + height) this.selected.add(key(s, i)); }); },
            end: (moved) => { this.box = null; if (moved) return; if (empty) this.exit(); else this.selected = kept; },
        };
    }

    shift(start, dx, dy) {
        const move = (p) => p && { x: p.x + dx, y: p.y + dy };
        this.selected.forEach((name) => { const [s, i] = name.split(':'); const was = start[s].points[i]; Object.assign(this.model[s].points[i], move(was), { in: move(was.in), out: move(was.out) }); });
    }

    // Line a point up with another point of the shape, with a guide to show it.
    align(at) {
        const by = 5 * this.unit, result = { ...at }; this.guides = [];
        const others = this.points().filter(({ s, i }) => !(this.tool === 'edit' && this.selected.has(key(s, i))));
        ['x', 'y'].forEach((axis) => { const close = others.map(({ p }) => p).filter((p) => Math.abs(p[axis] - at[axis]) <= by).sort((a, b) => Math.abs(a[axis] - at[axis]) - Math.abs(b[axis] - at[axis]))[0]; if (close) { result[axis] = close[axis]; this.guides.push({ from: close, axis }); } });
        this.guides = this.guides.map(({ from }) => [from, result]); return result;
    }

    onMove(event) {
        if (!this.active) return; const at = this.at(event);
        if (this.drag) {
            event.preventDefault(); event.stopImmediatePropagation(); this.guides = [];
            if (!this.moved && reach(at, this.from) < 3 * this.unit) return; this.moved = true; this.drag.move(at, event);
        } else { event.stopImmediatePropagation(); this.pointer = event.shiftKey && this.current !== null ? snapAngle(this.model[this.current].points.at(-1), at) : this.tool === 'pen' ? this.align(at) : at; }
        this.draw();
    }
    onUp(event) {
        if (!this.active || !this.drag) return; event.preventDefault(); event.stopImmediatePropagation();
        const { drag } = this; this.drag = null; this.guides = []; drag.end(this.moved); if (this.active) this.draw();
    }

    // ---- points

    endLine() { const sub = this.model[this.current]; this.current = null; if (sub && sub.points.length < 2) this.model = this.model.filter((item) => item !== sub); if (!this.id && !this.model.length) { this.exit(); return; } this.save(this.id ? 'Add line' : 'Draw shape'); }
    shapePoints(change, label) { if (!this.selected.size) return; this.selected.forEach((name) => { const [s, i] = name.split(':').map(Number); change(this.model[s], i); }); this.save(label); }
    toggleClosed() {
        const subs = new Set([...this.selected].map((name) => Number(name.split(':')[0]))); const list = subs.size ? [...subs].map((index) => this.model[index]) : this.model;
        const close = list.some((sub) => !sub.closed); list.forEach((sub) => { sub.closed = close; }); this.save(close ? 'Close shape' : 'Open shape');
    }
    removeSelected() {
        if (!this.selected.size) return;
        this.model = this.model.map((sub, s) => ({ ...sub, points: sub.points.filter((_, i) => !this.selected.has(key(s, i))) })); this.selected.clear(); this.save('Delete points');
    }

    onKey(event) {
        if (!this.active || event.target?.isContentEditable || event.target?.closest?.('input,textarea,select,.CodeMirror')) return;
        const pressed = keyOf(event), arrow = pressed.match(/^(shift\+)?arrow(left|right|up|down)$/);
        const run = {
            escape: () => this.finish(), enter: () => this.finish(), p: () => this.setTool('pen'), v: () => (this.id ? this.setTool('edit') : this.finish()),
            backspace: () => (this.current !== null ? this.stepBack() : this.removeSelected()), delete: () => this.removeSelected(),
            'mod+a': () => { this.selected = new Set(this.points().map(({ s, i }) => key(s, i))); this.draw(); },
            ...(this.current !== null ? { 'mod+z': () => this.stepBack() } : {}),
        }[pressed];
        // Everything else waits, except saving, zooming, undo and the like.
        if (!run && !arrow) { if (!/^mod\+|^space$|^[-=]$|^shift\+[0-9]$/.test(pressed) || /^mod\+(d|x|v|c|g|enter|backspace)$/.test(pressed)) { if (!/^(shift|control|meta|alt|tab)$/i.test(event.key)) { event.preventDefault(); event.stopImmediatePropagation(); } } return; }
        event.preventDefault(); event.stopImmediatePropagation(); if (run) { run(); return; }
        if (!this.selected.size) return; const by = arrow[1] ? 10 : 1, [dx, dy] = { left: [-by, 0], right: [by, 0], up: [0, -by], down: [0, by] }[arrow[2]];
        this.shift(structuredClone(this.model), dx, dy); this.save('Move points');
    }
    stepBack() { const sub = this.model[this.current]; sub.points.pop(); if (!sub.points.length) { this.model.splice(this.current, 1); this.current = null; if (!this.id) this.host = null; } this.draw(); }

    // ---- drawing

    draw() {
        if (!this.active || !this.layer) return; const u = this.unit; this.layer.replaceChildren();
        const add = (name, attributes) => { const el = this.doc.createElementNS(NS, name); Object.entries(attributes).forEach(([attribute, value]) => el.setAttribute(attribute, value)); this.layer.appendChild(el); return el; };
        const line = (a, b, cls) => add('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: cls, 'stroke-width': u });
        // The page's own shape follows live; the document waits for the end of the gesture.
        const { path } = this; if (this.id && path) path.setAttribute('d', pathData(mapModel(this.model, through(path.getScreenCTM().inverse())), 3));
        add('path', { d: pathData(this.model, 2), class: 'is-line', 'stroke-width': 1.5 * u });
        (this.guides || []).forEach(([a, b]) => line(a, b, 'is-guide'));
        const sub = this.current === null ? null : this.model[this.current], hit = this.tool === 'pen' && this.pointer && !this.drag ? this.hitPoint(this.pointer) : null, closing = sub && hit?.s === this.current && hit.i === 0 && sub.points.length > 1;
        if (sub && !sub.closed && this.pointer && !this.drag) { const last = sub.points.at(-1), first = sub.points[0], to = closing ? { x: first.x, y: first.y, in: first.in, out: null } : { ...this.pointer, in: null, out: null }; add('path', { d: pathData([{ closed: false, points: [last, to] }]), class: 'is-next', 'stroke-width': u }); }
        this.handles().forEach(({ p, side }) => { line(p, p[side], 'is-arm'); add('circle', { cx: p[side].x, cy: p[side].y, r: 3.5 * u, class: 'is-handle', 'stroke-width': 1.25 * u }); });
        this.points().forEach(({ p, s, i }) => { const size = (closing && s === this.current && i === 0 ? 11 : 7) * u; add('rect', { x: p.x - size / 2, y: p.y - size / 2, width: size, height: size, rx: isSmooth(p) ? size / 2 : 1 * u, class: `is-point${this.selected.has(key(s, i)) || (s === this.current && i === sub.points.length - 1) ? ' is-on' : ''}`, 'stroke-width': 1.25 * u }); });
        if (this.tool === 'edit' && this.pointer && !this.drag && !this.hitPoint(this.pointer) && !this.hitHandle(this.pointer)) { const on = nearestOn(this.model, this.pointer); if (on && on.distance <= 6 * u) add('circle', { cx: on.x, cy: on.y, r: 3 * u, class: 'is-add' }); }
        if (this.box) add('rect', { ...this.box, class: 'is-box', 'stroke-width': u });
        this.layer.classList.toggle('is-pen', this.tool === 'pen'); this.renderBar();
    }
    renderBar() {
        if (this.bar.classList.contains('is-message')) return; this.bar.hidden = false; const some = this.selected.size > 0, { edit, pen, corner, smooth, close, remove } = this.buttons;
        edit.setAttribute('aria-pressed', String(this.tool === 'edit')); pen.setAttribute('aria-pressed', String(this.tool === 'pen'));
        [edit, corner, smooth, close, remove].forEach((el) => { el.hidden = !this.id; }); [corner, smooth, remove].forEach((el) => { el.disabled = !some; });
        close.textContent = this.model.some((sub) => !sub.closed) ? 'Close' : 'Open'; close.title = close.textContent === 'Close' ? 'Join the ends' : 'Take the last side away';
        this.hint.textContent = this.tool === 'pen' ? (this.current === null ? 'Click for a corner, drag for a curve' : this.model[this.current].points.length > 2 ? 'Click the first point to close, or press Enter' : 'Keep going') : some ? '' : 'Click the line to add a point, drag it to bend';
    }
}
