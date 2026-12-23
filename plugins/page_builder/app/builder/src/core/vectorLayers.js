import { boundsOf, ellipseModel, mapModel, parsePath, pathData, rectModel } from './vectorPath.js';
import { MERGES, mergeModels } from './vectorMerge.js';

// Between the page and the path model: where a shape sits on the canvas, what counts as a shape,
// and turning rectangles, ovals and pasted SVGs into shapes whose points can be edited.
const NS = 'http://www.w3.org/2000/svg';
const px = (size) => ({ size: Math.round(size * 100) / 100, unit: 'px' });
export const through = (matrix) => (p) => ({ x: matrix.a * p.x + matrix.c * p.y + matrix.e, y: matrix.b * p.x + matrix.d * p.y + matrix.f });
const elementOf = (runtime, id) => runtime.canvas.instances.get(id)?.element || null;
const viewOf = (element) => element.ownerDocument.defaultView;

// Where position: absolute; left: 0; top: 0 inside `host` really is, however it is rotated or scaled.
export function originOf(host) {
    const probe = host.ownerDocument.createElementNS(NS, 'svg'); probe.dataset.inkEditorOnly = '';
    probe.style.cssText = 'position:absolute;left:0;top:0;width:10px;height:10px;margin:0;padding:0;border:0;transform:none;overflow:visible';
    host.appendChild(probe); const matrix = probe.getScreenCTM(); probe.remove(); return matrix;
}

const radiiOf = (element) => {
    const css = viewOf(element).getComputedStyle(element);
    return ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((corner) => { const value = css[`border${corner}Radius`]; return /%/.test(value) ? parseFloat(value) / 100 * Math.min(element.offsetWidth, element.offsetHeight) : parseFloat(value) || 0; });
};

export function isShape(runtime, node) {
    return Boolean(node) && !node.settings.locked && (node.type === 'vector' || (['frame', 'container', 'div'].includes(node.type) && !node.children?.length));
}

// A layer's outline in canvas coordinates.
export function outlineOf(runtime, node) {
    const element = elementOf(runtime, node.id); if (!element) return null;
    if (node.type === 'vector') { const matrix = element.querySelector('.ink-el-vector-path')?.getScreenCTM(); return matrix && mapModel(parsePath(node.settings.d), through(matrix)); }
    const css = viewOf(element).getComputedStyle(element), matrix = originOf(element);
    const left = parseFloat(css.borderLeftWidth) || 0, top = parseFloat(css.borderTopWidth) || 0;
    // An oval written as 50% is a true ellipse, not a box with round ends.
    const oval = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].every((corner) => css[`border${corner}Radius`] === '50%');
    const width = element.offsetWidth, height = element.offsetHeight;
    const model = oval ? ellipseModel(width / 2, height / 2, width / 2, height / 2) : rectModel(width, height, radiiOf(element));
    return mapModel(model, (p) => through(matrix)({ x: p.x - left, y: p.y - top }));
}

const paintOf = (runtime, node) => {
    const base = node.styles?.desktop?.base || {}, keep = (names) => Object.fromEntries(names.filter((name) => base[name] !== undefined).map((name) => [name, structuredClone(base[name])]));
    const layer = keep(['opacity', 'filter', 'mix-blend-mode', 'z-index']);
    if (node.type === 'vector') return { settings: Object.fromEntries(['paint', 'gradientFrom', 'gradientTo', 'gradientAngle', 'label'].filter((name) => node.settings[name] !== undefined).map((name) => [name, node.settings[name]])), base: { ...layer, ...keep(['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin']) } };
    const background = String(base.background || ''), stops = background.match(/#[\da-f]{3,8}\b|(?:rgb|hsl)a?\([^)]*\)|var\(--[^)]*\)/gi) || [];
    const gradient = /linear-gradient/.test(background) && stops.length > 1, css = viewOf(elementOf(runtime, node.id)).getComputedStyle(elementOf(runtime, node.id));
    const border = parseFloat(css.borderTopWidth) > 0 && css.borderTopStyle !== 'none';
    return {
        settings: gradient ? { paint: 'gradient', gradientFrom: stops[0], gradientTo: stops.at(-1), gradientAngle: (parseFloat(background.match(/(-?[\d.]+)deg/)?.[1] ?? 180) + 270) % 360 } : {},
        base: { ...layer, fill: base['background-color'] || stops[0] || (background && !/\(/.test(background) ? background : '') || css.backgroundColor, ...(border ? { stroke: css.borderTopColor, 'stroke-width': px(parseFloat(css.borderTopWidth)) } : {}) },
    };
};

// The settings and box that draw `model` (canvas coordinates) inside `host`.
export function placedShape(host, model) {
    const local = mapModel(model, through(originOf(host).inverse())), box = boundsOf(local), width = Math.max(1, box.width), height = Math.max(1, box.height);
    const n = (value) => Math.round(value * 100) / 100;
    return {
        settings: { d: pathData(mapModel(local, (p) => ({ x: p.x - box.x, y: p.y - box.y }))), viewBox: `0 0 ${n(width)} ${n(height)}` },
        base: { position: 'absolute', left: px(box.x), top: px(box.y), width: px(width), height: px(height) },
    };
}

export function hostOf(runtime, id) {
    const element = elementOf(runtime, id); return element?.parentElement || runtime.canvas.root;
}

// In a stack or grid the new shape keeps the old layer's place in the line.
const flowing = (runtime, node) => { const element = elementOf(runtime, node.id); return element && !['absolute', 'fixed'].includes(viewOf(element).getComputedStyle(element).position); };
function replaceWith(runtime, node, model, paint) {
    const { settings, base } = placedShape(hostOf(runtime, node.id), model);
    if (flowing(runtime, node)) { base.position = 'relative'; delete base.left; delete base.top; }
    const parent = runtime.document.parentOf(node.id), siblings = (parent || runtime.document.data).children;
    return runtime.insert('vector', { parentId: parent?.id || null, index: siblings.findIndex((child) => child.id === node.id) }, { settings: { ...paint.settings, ...settings }, styles: { desktop: { base: { ...paint.base, ...base } } } });
}

const inOrder = (runtime, ids) => { const order = []; const visit = (node) => { if (ids.has(node.id)) order.push(node); (node.children || []).forEach(visit); }; runtime.document.data.children.forEach(visit); return order; };
export function canMerge(runtime) {
    const ids = runtime.selection.selectedIds; return ids.size > 1 && [...ids].every((id) => isShape(runtime, runtime.document.get(id)));
}
export function merge(runtime, operation) {
    if (!canMerge(runtime)) return false;
    const nodes = inOrder(runtime, runtime.selection.selectedIds), models = nodes.map((node) => outlineOf(runtime, node)); if (models.some((model) => !model?.length)) return false;
    const model = mergeModels(models, operation); if (!model.length) return false; // Nothing left, such as two shapes that never meet.
    const paint = paintOf(runtime, nodes[0]); let made;
    runtime.history.begin(`${MERGES[operation]} shapes`);
    try { made = replaceWith(runtime, nodes[0], model, paint); runtime.removeMany(nodes.map((node) => node.id)); } finally { runtime.history.commit(); }
    runtime.selection.select(made.id); return made;
}

const DRAWN = 'path,rect,circle,ellipse,line,polyline,polygon';
// The editor puts its own toolbar, icons included, inside the selected layer. Those are not the drawing.
const partsOf = (svg, selector) => [...svg.querySelectorAll(selector)].filter((el) => !el.closest('defs') && !el.closest('[data-ink-editor-only],.ink-editor-toolbar') && el.parentElement.closest('svg') === svg);
const num = (element, name) => element[name]?.baseVal?.value ?? (parseFloat(element.getAttribute(name)) || 0);
function geometryOf(element) {
    const n = (name) => num(element, name);
    switch (element.localName) {
    case 'path': return parsePath(element.getAttribute('d'));
    case 'rect': { const rx = n('rx') || n('ry'), radius = Math.min(rx, n('width') / 2, n('height') / 2); return mapModel(rectModel(n('width'), n('height'), [radius, radius, radius, radius]), (p) => ({ x: p.x + n('x'), y: p.y + n('y') })); }
    case 'circle': return ellipseModel(n('cx'), n('cy'), n('r'), n('r'));
    case 'ellipse': return ellipseModel(n('cx'), n('cy'), n('rx'), n('ry'));
    case 'line': return parsePath(`M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`);
    default: return parsePath(`M${element.getAttribute('points') || ''}${element.localName === 'polygon' ? 'Z' : ''}`);
    }
}

// Why a pasted SVG has to stay one picture, or '' when it can be taken apart.
export function svgProblem(svg) {
    if (!svg) return 'This SVG has nothing to edit.';
    if (partsOf(svg, 'text,image,use,mask,clipPath,filter,pattern,svg').length || svg.querySelector('defs :is(mask,clipPath,filter,pattern)')) return 'This SVG uses text, masks or effects, so it stays one picture.';
    const shapes = partsOf(svg, DRAWN); if (!shapes.length) return 'This SVG has nothing to edit.';
    if (shapes.length > 200) return 'This SVG has too many shapes to edit here.';
    if (shapes.some((el) => { const css = viewOf(el).getComputedStyle(el); return /url\(/.test(css.fill + css.stroke); })) return 'This SVG uses gradients, so it stays one picture.';
    return '';
}

export function canConvert(runtime, node) { return Boolean(node) && !node.settings.locked && (node.type === 'svg' || (node.type !== 'vector' && isShape(runtime, node))); }

// Rectangles, ovals and SVGs become shapes with points. Several paths come out as one frame of
// shapes that still scales as a whole. Returns the shape to edit, or { problem }.
export function convert(runtime, id) {
    const node = runtime.document.get(id); if (!canConvert(runtime, node)) return null;
    if (node.type !== 'svg') {
        const paint = paintOf(runtime, node), model = outlineOf(runtime, node); let made;
        runtime.history.begin('Make editable shape');
        try { made = replaceWith(runtime, node, model, { ...paint, settings: { ...paint.settings, label: node.settings.label } }); runtime.removeMany([id]); } finally { runtime.history.commit(); }
        runtime.selection.select(made.id); return made;
    }
    const svg = elementOf(runtime, id), problem = svgProblem(svg); if (problem) return { problem };
    const drawn = partsOf(svg, DRAWN).map((el) => {
        const css = viewOf(el).getComputedStyle(el), matrix = el.getScreenCTM(), scale = Math.sqrt(Math.abs(matrix.a * matrix.d - matrix.b * matrix.c)), stroke = css.stroke !== 'none' && parseFloat(css.strokeWidth) > 0;
        const opacity = parseFloat(css.opacity) * (css.fill === 'none' ? parseFloat(css.strokeOpacity) : parseFloat(css.fillOpacity));
        return { model: mapModel(geometryOf(el), through(matrix)), hidden: css.display === 'none' || css.visibility === 'hidden' || (css.fill === 'none' && !stroke), base: { fill: css.fill, ...(stroke ? { stroke: css.stroke, 'stroke-width': px(parseFloat(css.strokeWidth) * scale), 'stroke-linecap': css.strokeLinecap, 'stroke-linejoin': css.strokeLinejoin } : {}), ...(opacity < 1 ? { opacity } : {}) } };
    }).filter((item) => item.model.length && !item.hidden);
    if (!drawn.length) return { problem: 'This SVG has nothing to edit.' };
    const parent = runtime.document.parentOf(id), at = { parentId: parent?.id || null, index: (parent || runtime.document.data).children.findIndex((child) => child.id === id) };
    const css = viewOf(svg).getComputedStyle(svg), width = parseFloat(css.width), height = parseFloat(css.height), label = node.settings.label || node.settings['aria-label'] || 'Drawing';
    const styles = structuredClone(node.styles || {}); styles.desktop ??= {}; const own = styles.desktop.base = { ...styles.desktop.base };
    ['fill', 'stroke', 'height'].forEach((name) => { delete own[name]; }); own.width ??= px(width); own['aspect-ratio'] = `${Math.round(width * 100) / 100} / ${Math.round(height * 100) / 100}`; own.display = 'block';
    if (!own.position || own.position === 'static') own.position = 'relative';
    const inside = through(svg.getScreenCTM().inverse()), view = svg.viewBox.baseVal, whole = view && view.width ? view : { x: 0, y: 0, width, height };
    const part = (size, of) => ({ size: Math.round(size / of * 1e4) / 100, unit: '%' });
    const children = drawn.map(({ model, base }, index) => {
        const local = mapModel(model, inside), box = boundsOf(local), w = Math.max(box.width, whole.width / 1000), h = Math.max(box.height, whole.height / 1000);
        return runtime.create('vector', { settings: { label: `Shape ${index + 1}`, d: pathData(mapModel(local, (p) => ({ x: p.x - box.x, y: p.y - box.y })), 3), viewBox: `0 0 ${Number(w.toFixed(3))} ${Number(h.toFixed(3))}` }, styles: { desktop: { base: { ...base, position: 'absolute', left: part(box.x - whole.x, whole.width), top: part(box.y - whole.y, whole.height), width: part(w, whole.width), height: part(h, whole.height) } } } });
    });
    let made;
    runtime.history.begin('Take SVG apart');
    try { made = runtime.insert('frame', at, { settings: { label }, styles, children }); runtime.removeMany([id]); } finally { runtime.history.commit(); }
    runtime.selection.select(children.length === 1 ? children[0].id : made.id); return children.length === 1 ? children[0] : made;
}
