// Where every property lives in the inspector, in the order and with the names people already know
// from Framer and Figma. Element definitions keep declaring their own sections; this module is the
// one place that turns them into: content, Position, Size, Layout, Text, Styles, Effects,
// Transforms, Link, then the rare things. Nothing is ever dropped: a property that is not set and
// not essential waits behind its section's "+", and search finds all of them.

export const SECTIONS = ['Position', 'Size', 'Layout', 'Text', 'Styles', 'Effects', 'Transforms', 'Link', 'Component', 'Dynamic data', 'Advanced'];

const SECTION_FOR = {
    Positioning: 'Position', Position: 'Position',
    Constraints: 'Size', Sizing: 'Size', 'Image sizing': 'Size', 'Flex item': 'Size', 'Grid item': 'Size',
    Layout: 'Layout', Container: 'Layout', Frame: 'Layout', Grid: 'Layout', Spacing: 'Layout', Alignment: 'Layout',
    Typography: 'Text', 'Text shadow': 'Text', Font: 'Text',
    Appearance: 'Styles', Fill: 'Styles', Background: 'Styles', Stroke: 'Styles', Border: 'Styles', Shadow: 'Styles',
    Overlay: 'Styles', Surface: 'Styles', Effects: 'Styles', Decorations: 'Styles', 'Shape divider': 'Styles', Filter: 'Styles',
    Transform: 'Transforms',
    Motion: 'Effects', Animation: 'Effects', 'Exit animation': 'Effects', Sticky: 'Effects', Interaction: 'Effects',
    States: 'Component', 'Component states': 'Component', Data: 'Dynamic data',
    Semantics: 'Advanced', Accessibility: 'Advanced', Attributes: 'Advanced', 'Custom attributes': 'Advanced',
    'Additional Options': 'Advanced', Anchor: 'Advanced', Reference: 'Advanced',
};

// Names an element's own sections use for things that only mean "style" when they sit on the style
// tab: a filter gallery's "Filter" or a nav's "Layout" choices on the content tab are content.
const CONTENT_KEEPS = new Set(['Filter', 'Interaction', 'Animation', 'Container', 'Grid', 'Overlay', 'Background', 'Text']);

const SIZE_NAMES = new Set(['width', 'height', 'min-width', 'max-width', 'min-height', 'max-height', 'aspect-ratio', 'image-width', 'image-height', 'image-max-width', 'image-max-height', 'image-aspect-ratio']);
const STYLE_NAMES = new Set(['opacity', 'border-radius', 'overflow', 'cursor', 'pointer-events', 'mix-blend-mode', 'box-shadow', 'filter', 'backdrop-blur', 'backdrop-filter', 'background', 'background-color', 'background-image', 'clip-shape', 'mask-fade']);
const TEXT_NAMES = new Set(['typography', 'color', 'text-align', 'text-shadow', '-webkit-text-stroke', 'text-fill', 'line-clamp', 'text-wrap', 'link-color', 'textReveal']);

// What Framer calls it. The element's own wording stays searchable.
const LABELS = {
    '__layout-flow': 'Type', '__positioning': 'Type', '__resizing': 'Size', '__alignment-gap': 'Align',
    'border-radius': 'Radius', border: 'Border', 'box-shadow': 'Shadow', 'mix-blend-mode': 'Blending', 'z-index': 'Z index',
    'min-width': 'Min width', 'max-width': 'Max width', 'min-height': 'Min height', 'max-height': 'Max height',
    interactions: 'Interactions', motion: 'Animation', cursor: 'Cursor', translate: 'Offset', filter: 'Filters', 'background-overlay': 'Overlay', background: 'Fill', transform: 'Custom', 'aspect-ratio': 'Ratio', 'justify-content': 'Justify', 'align-content': 'Rows', 'image-max-width': 'Max width', 'image-max-height': 'Max height',
};

const ESSENTIAL_TYPES = new Set(['positioning', 'resizing', 'layout-flow', 'alignment-gap', 'background', 'typography', 'structure']);
const ESSENTIAL_NAMES = new Set(['width', 'height', 'image-width', 'image-height', 'color', 'text-align', 'background-color', 'border-radius', 'opacity', 'gap', 'columns', 'masonry-columns', 'grid-template-columns', 'paint', 'fill', 'gradientFrom', 'gradientTo', 'gradientAngle', 'stroke', 'stroke-width']);

const ORDER = {
    Position: ['__positioning', 'z-index', 'sticky'],
    Size: ['__resizing', 'width', 'height', 'image-width', 'image-height', 'min-width', 'max-width', 'min-height', 'max-height', 'aspect-ratio'],
    Layout: ['__layout-flow', 'masonry-columns', 'grid-template-columns', 'grid-template-rows', '__alignment-gap', 'columns', 'gap', 'padding', 'margin'],
    Text: ['typography', 'color', 'text-align'],
    Styles: ['paint', 'fill', 'gradientFrom', 'gradientTo', 'gradientAngle', 'stroke', 'stroke-width', 'opacity', 'background', 'background-color', 'background-overlay', 'border-radius', 'border', 'box-shadow', 'filter', 'backdrop-blur', 'overflow', 'mix-blend-mode', 'cursor'],
    Effects: ['motion', 'textReveal', 'drawLine', 'drawTime', 'interactions', 'sticky', 'motionGroup', 'shared-name'],
    Transforms: ['rotate', 'scale', 'translate'],
};

export function sectionFor(control, type = '') {
    const { name, section, tab } = control;
    if (control.type === 'data-binding') return 'Dynamic data';
    if (control.type === 'state-names') return 'Component';
    if (control.type === 'interactions' || control.type === 'motion' || control.type === 'motion-group' || control.type === 'sticky' || name === 'shared-name' || name === 'textReveal') return 'Effects';
    if (control.type === 'positioning') return 'Position';
    if (control.type === 'resizing') return 'Size';
    if (control.type === 'layout-flow' || control.type === 'alignment-gap') return 'Layout';
    if (name === 'link' && tab === 'content') return 'Link';
    if (name === 'tag' && tab === 'content' && ['Content', 'Semantics'].includes(section)) return 'Advanced';
    if (name === 'icon' && tab === 'content' && section === 'Layout') return 'Content';
    // Layers inside an element (a quote's author, a card's title) keep their own heading, so two
    // "Color" rows are never mixed up.
    const known = SECTION_FOR[section];
    if (control.target === 'styles' && known) {
        if (SIZE_NAMES.has(name)) return 'Size';
        if (STYLE_NAMES.has(name)) return 'Styles';
        if (TEXT_NAMES.has(name) && known !== 'Styles') return 'Text';
        if (name === 'padding' || name === 'margin') return 'Layout';
        if (name === 'transform-origin' || name === 'rotate') return 'Transforms';
    }
    if (type === 'button' && ['Button', 'Surface'].includes(section)) return name === 'color' ? 'Text' : name === 'padding' ? 'Layout' : 'Styles';
    if (!known || (tab === 'content' && CONTENT_KEEPS.has(section) && control.target !== 'styles')) return section || 'Content';
    return known;
}

const blank = (value) => value === undefined || value === null || value === '' || value === 'none' || value === false;
const stripped = (value) => {
    if (blank(value)) return null;
    if (Array.isArray(value)) return value.length ? value.map(stripped) : null;
    if (typeof value === 'object') {
        const entries = Object.entries(value).filter(([key, item]) => !['unit', 'linked'].includes(key) && stripped(item) !== null);
        return entries.length ? Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, stripped(item)])) : null;
    }
    return value;
};

// Has the author (or the template) given this property a value of its own?
export function isSet(control, node, fresh = null) {
    const none = (value) => /^min-/.test(control.name) && /^0(px|%|v[wh]|r?em)?$/.test(String(value?.size ?? value).trim()); // no minimum
    const differs = (value, base) => { const mine = none(value) ? null : stripped(value); return mine !== null && JSON.stringify(mine) !== JSON.stringify(stripped(base)); };
    if (control.target === 'settings' || (control.target !== 'styles' && control.tab === 'content')) {
        return differs(node.settings?.[control.name], fresh?.settings?.[control.name] ?? control.default);
    }
    // A value stored for any screen size or state counts: hiding it would make a phone-only
    // override impossible to find from the desktop view.
    return Object.entries(node.styles || {}).some(([device, states]) => Object.entries(states || {}).some(([state, values]) => (
        values && typeof values === 'object' && differs(values[control.name], fresh?.styles?.[device]?.[state]?.[control.name])
    )));
}

// Turn an element's controls into ordered inspector entries.
//   shown     on screen without asking
//   optional  can be added from "+" and taken away again
//   relevant  offered in "+"; the rest (grid settings outside a grid) is still found by search
export function layoutInspector(controls, { node, fresh = null, parentDisplay = '', pinned = new Set() } = {}) {
    const entries = controls.map((control, index) => {
        const section = sectionFor(control, node.type);
        const generic = SECTIONS.includes(section);
        const set = isSet(control, node, fresh);
        const essential = !generic || (ESSENTIAL_TYPES.has(control.type) && control.name !== 'background-overlay') || (ESSENTIAL_NAMES.has(control.name) && section !== 'Advanced')
            // An element's own choices that share a standard section ("Alignment" of a button, a
            // gallery's columns) are the reason the author picked that element.
            || (control.tab === 'content' && ['Layout', 'Styles', 'Text'].includes(section) && control.target !== 'styles');
        const flexItem = control.section === 'Flex item', gridItem = control.section === 'Grid item';
        const relevant = flexItem ? /flex|grid/.test(parentDisplay) && (control.name === 'align-self' || /flex/.test(parentDisplay)) : gridItem ? /grid/.test(parentDisplay) : true;
        return {
            control: { ...control, section, label: generic && !control.part ? (LABELS[control.name] || control.label) : control.label },
            section, generic, index, set, optional: !essential, relevant,
            shown: essential || set || pinned.has(control.name),
            text: `${control.label || ''} ${LABELS[control.name] || ''} ${control.name || ''} ${control.section || ''} ${section} ${control.type || ''}`.toLowerCase(),
        };
    });
    const own = [...new Set(entries.filter((entry) => !entry.generic).map((entry) => entry.section))];
    const contentOwn = own.filter((name) => entries.some((entry) => entry.section === name && entry.control.tab === 'content')).sort((a, b) => (b === 'Content') - (a === 'Content'));
    const styleOwn = own.filter((name) => !contentOwn.includes(name));
    const cut = SECTIONS.indexOf('Styles') + 1;
    const order = [...contentOwn, ...SECTIONS.slice(0, cut), ...styleOwn, ...SECTIONS.slice(cut)];
    const rank = (entry) => { const at = (ORDER[entry.section] || []).indexOf(entry.control.name); return at === -1 ? 100 + entry.index : at; };
    return order.map((name) => {
        const list = entries.filter((entry) => entry.section === name).sort((a, b) => rank(a) - rank(b));
        if (!list.length) return null;
        const generic = SECTIONS.includes(name);
        // An element's own style parts open once they are used; its content is always open.
        const open = generic || contentOwn.includes(name) || list.some((entry) => entry.set || entry.control.target === 'settings');
        return { name, generic, open, entries: list };
    }).filter(Boolean);
}
