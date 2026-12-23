import { normalizeDraw } from './drawRuntime.js';

// A shape drawn with the pen: one path that fills its layer's box, so it moves, resizes, rotates
// and animates like any other layer. Its colours live on the path.
const NS = 'http://www.w3.org/2000/svg';
const style = (name, type, label, extra = {}) => ({ tab: 'style', target: 'styles', section: 'Fill', name, type, label, part: 'path', states: ['base', 'hover'], ...extra });
const setting = (name, type, label, extra = {}) => ({ tab: 'style', target: 'settings', section: 'Fill', name, type, label, ...extra });
const stroked = { section: 'Stroke' };
const drawing = (name, type, label, extra = {}) => ({ tab: 'advanced', target: 'settings', section: 'Motion', name, type, label, ...extra });

// A shape's box is not a surface: a fill, border or shadow on it would draw a rectangle.
const BOX_ONLY = new Set(['background', 'background-color', 'background-overlay', 'border', 'border-radius', 'box-shadow', 'overflow']);

export const BLOB = 'M52 3C74 -3 97 14 99 39C101 63 87 77 73 90C58 103 33 101 17 87C1 73 -3 52 4 34C11 15 30 9 52 3Z';
export default function registerInkVectorElement(registry) {
    // Position, size, transforms, effects and motion are the ones every layer has.
    const shared = registry.get('frame').controls.filter((control) => control.tab === 'advanced' && !BOX_ONLY.has(control.name));
    registry.register({
        type: 'vector', title: 'Shape', icon: 'lucide:pen-tool', category: 'Basic', acceptsChildren: false,
        defaults: { settings: { d: BLOB, viewBox: '0 0 100 100', paint: 'solid' }, styles: { base: { width: { size: 160, unit: 'px' }, height: { size: 160, unit: 'px' }, fill: '#d9d9d9' } } },
        selectors: { root: '&', path: '.ink-el-vector-path' },
        controls: [
            setting('paint', 'choose', 'Fill type', { options: [{ value: 'solid', label: 'Colour' }, { value: 'gradient', label: 'Gradient' }, { value: 'none', label: 'None' }], default: 'solid' }),
            style('fill', 'color', 'Fill', { condition: { not: { paint: ['gradient', 'none'] } } }),
            setting('gradientFrom', 'color', 'From', { condition: { paint: 'gradient' } }),
            setting('gradientTo', 'color', 'To', { condition: { paint: 'gradient' } }),
            setting('gradientAngle', 'number', 'Angle', { min: 0, max: 360, default: 90, condition: { paint: 'gradient' } }),
            style('stroke', 'color', 'Stroke', stroked),
            style('stroke-width', 'size', 'Stroke width', { ...stroked, units: ['px'] }),
            style('stroke-dasharray', 'select', 'Stroke style', { ...stroked, options: [{ value: '', label: 'Solid' }, { value: '12 8', label: 'Dashed' }, { value: '0.1 8', label: 'Dotted' }] }),
            style('stroke-linecap', 'choose', 'Line ends', { ...stroked, options: [{ value: 'butt', label: 'Flat' }, { value: 'round', label: 'Round' }, { value: 'square', label: 'Square' }] }),
            style('stroke-linejoin', 'choose', 'Corners', { ...stroked, options: [{ value: 'miter', label: 'Sharp' }, { value: 'round', label: 'Round' }, { value: 'bevel', label: 'Cut' }] }),
            drawing('drawLine', 'select', 'Draw the line', { options: [{ value: '', label: 'No' }, { value: 'enter', label: 'When it comes into view' }, { value: 'scroll', label: 'As the page scrolls' }, { value: 'load', label: 'When the page opens' }], description: 'The stroke draws itself, then the fill appears.' }),
            drawing('drawTime', 'number', 'Drawing time (ms)', { min: 100, max: 10000, step: 100, default: 1400, condition: { drawLine: ['enter', 'load'] } }),
            ...shared,
            { tab: 'content', target: 'settings', section: 'Accessibility', name: 'alt', type: 'text', label: 'Describe it', description: 'Leave empty when the shape is only decoration.' },
            { tab: 'content', target: 'settings', section: 'Attributes', name: 'd', type: 'code', label: 'Path data' },
        ],
        render: ({ domDocument }, node) => {
            const { settings } = node; const make = (name, attributes = {}) => { const el = domDocument.createElementNS(NS, name); Object.entries(attributes).forEach(([key, value]) => el.setAttribute(key, String(value))); return el; };
            const root = domDocument.createElement('div'); root.className = 'ink-el-vector';
            const box = /^\s*-?[\d.]+([\s,]+-?[\d.]+){3}\s*$/.test(settings.viewBox || '') ? settings.viewBox : '0 0 100 100';
            const svg = make('svg', { class: 'ink-el-vector-svg', viewBox: box, preserveAspectRatio: 'none', focusable: 'false' });
            const words = String(settings.alt || '').trim(); if (words) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', words); } else svg.setAttribute('aria-hidden', 'true');
            const path = make('path', { class: 'ink-el-vector-path', d: /^[\sMmLlHhVvCcSsQqTtAaZz\d.,+\-eE]*$/.test(settings.d || '') ? settings.d || '' : '', 'fill-rule': 'evenodd', 'vector-effect': 'non-scaling-stroke' });
            if (settings.paint === 'none') path.style.fill = 'none';
            if (settings.paint === 'gradient') {
                const id = `ink-vector-${node.id}`; const defs = make('defs'); const gradient = make('linearGradient', { id, gradientTransform: `rotate(${Number(settings.gradientAngle ?? 90) || 0} .5 .5)` });
                [[0, settings.gradientFrom || '#a855f7'], [1, settings.gradientTo || '#f97316']].forEach(([offset, colour]) => { const stop = make('stop', { offset }); stop.style.stopColor = colour; gradient.appendChild(stop); });
                defs.appendChild(gradient); svg.appendChild(defs); path.style.fill = `url("#${id}")`;
            }
            const draw = normalizeDraw(settings); if (draw) root.dataset.inkDraw = JSON.stringify(draw);
            svg.appendChild(path); root.appendChild(svg); return root;
        },
    });
    return registry;
}
