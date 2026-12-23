import { liftStyleSettings } from './styleSettings.js';
const clone = (value) => value == null ? value : structuredClone(value);
import { mergeStyles, normalizeStyles, emptyStyles, yieldSizeFloors } from './StyleValueModel.js';

// Component states and interactions are a universal element contract, not a per-type feature:
// any layer can be a state provider ("monthly / yearly") and any layer can trigger a change.
// Registering them once here keeps every element type — including imported DOM — equally capable
// without repeating two control descriptors a hundred times.
const INTERACTION_CONTROLS = [
    { tab: 'advanced', target: 'settings', section: 'Interaction', name: 'stateNames', type: 'state-names', label: 'Component states' },
    { tab: 'advanced', target: 'settings', section: 'Interaction', name: 'interactions', type: 'interactions', label: 'Interactions' },
];

// Class and ID are element attributes, not a per-type feature: any layer can carry them, so custom
// CSS, anchor links, and interactions can target a container exactly as they target a heading. The
// renderer already applies both to every node; this is the missing way to author them.
// Layer properties every element has in a design tool, so a page can reach Framer-level layouts
// without custom CSS: place a layer across grid tracks, align it inside its cell, frost what is
// behind it, blend it, clamp or balance its text, and let clicks pass through decoration.
const TEXT_TYPES = new Set(['heading', 'paragraph', 'text', 'rich-text', 'button', 'link', 'text-editor']);
const LAYER_CONTROLS = [
    { tab: 'advanced', target: 'styles', section: 'Grid item', name: 'grid-column', type: 'text', label: 'Columns', placeholder: 'span 2', responsive: true },
    { tab: 'advanced', target: 'styles', section: 'Grid item', name: 'grid-row', type: 'text', label: 'Rows', placeholder: 'span 1', responsive: true },
    { tab: 'advanced', target: 'styles', section: 'Grid item', name: 'justify-self', type: 'choose', label: 'Align in cell', options: [{ value: 'start', label: 'Start' }, { value: 'center', label: 'Center' }, { value: 'end', label: 'End' }, { value: 'stretch', label: 'Fill' }], responsive: true },
    { tab: 'style', target: 'styles', section: 'Effects', name: 'backdrop-blur', type: 'size', label: 'Background blur', units: ['px'], states: ['base', 'hover'] },
    { tab: 'style', target: 'styles', section: 'Effects', name: 'mix-blend-mode', type: 'select', label: 'Blend mode', options: ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'soft-light', 'difference', 'exclusion', 'luminosity'] },
    { tab: 'style', target: 'styles', section: 'Effects', name: 'clip-shape', type: 'select', label: 'Shape', options: [{ value: '', label: 'Rectangle' }, { value: 'circle', label: 'Circle' }, { value: 'ellipse', label: 'Ellipse' }, { value: 'pill', label: 'Pill' }, { value: 'triangle', label: 'Triangle' }, { value: 'diamond', label: 'Diamond' }, { value: 'hexagon', label: 'Hexagon' }, { value: 'arch', label: 'Arch' }, { value: 'slant', label: 'Slanted edge' }, { value: 'ticket', label: 'Ticket' }] },
    { tab: 'style', target: 'styles', section: 'Effects', name: 'mask-fade', type: 'select', label: 'Fade', options: [{ value: '', label: 'None' }, { value: 'bottom', label: 'Fade out bottom' }, { value: 'top', label: 'Fade out top' }, { value: 'sides', label: 'Fade out sides' }, { value: 'edges', label: 'Fade out edges' }, { value: 'radial', label: 'Spotlight' }] },
    { tab: 'advanced', target: 'styles', section: 'Interaction', name: 'shared-name', type: 'text', label: 'Shared transition', placeholder: 'e.g. case-photo', help: 'Give a layer on this page and one on the next page the same name and it morphs between them when the visitor changes page (needs a page transition on both pages).' },
    { tab: 'advanced', target: 'styles', section: 'Interaction', name: 'pointer-events', type: 'choose', label: 'Clicks', options: [{ value: 'auto', label: 'Receive' }, { value: 'none', label: 'Pass through' }] },
];
const TEXT_LAYER_CONTROLS = [
    { tab: 'style', target: 'styles', section: 'Typography', name: 'text-fill', type: 'select', label: 'Text fill', options: [{ value: '', label: 'Solid colour' }, { value: 'accent', label: 'Accent gradient' }, { value: 'sunset', label: 'Sunset' }, { value: 'ocean', label: 'Ocean' }, { value: 'aurora', label: 'Aurora' }, { value: 'mono', label: 'Silver' }] },
    { tab: 'style', target: 'styles', section: 'Typography', name: 'line-clamp', type: 'number', label: 'Max lines', responsive: true },
    { tab: 'advanced', target: 'settings', section: 'Motion', name: 'textReveal', type: 'select', label: 'Text reveal', options: [{ value: '', label: 'None' }, { value: 'words', label: 'Word by word' }, { value: 'lines', label: 'Line by line' }, { value: 'letters', label: 'Letter by letter' }] },
    { tab: 'advanced', target: 'settings', section: 'Motion', name: 'textRevealTrigger', type: 'choose', label: 'Reveal when', options: [{ value: 'enter', label: 'In view' }, { value: 'load', label: 'Page load' }], condition: { textReveal: '__not_empty__' } },
    { tab: 'advanced', target: 'settings', section: 'Motion', name: 'textRevealStagger', type: 'number', label: 'Stagger (ms)', condition: { textReveal: '__not_empty__' } },
    { tab: 'advanced', target: 'settings', section: 'Motion', name: 'textRevealDelay', type: 'number', label: 'Delay (ms)', condition: { textReveal: '__not_empty__' } },
    { tab: 'style', target: 'styles', section: 'Typography', name: 'text-wrap', type: 'choose', label: 'Wrap', options: [{ value: 'wrap', label: 'Normal' }, { value: 'balance', label: 'Balance' }, { value: 'pretty', label: 'Pretty' }, { value: 'nowrap', label: 'None' }], responsive: true },
];

const IDENTITY_CONTROLS = [
    { tab: 'advanced', target: 'settings', section: 'Custom attributes', name: 'cssId', type: 'text', label: 'CSS ID' },
    { tab: 'advanced', target: 'settings', section: 'Custom attributes', name: 'cssClasses', type: 'text', label: 'CSS classes', description: 'Space-separated classes. Custom CSS and interactions can target them.' },
];

export default class ElementRegistry {    constructor() { this.definitions = new Map(); }

    register(definition) {
        if (!definition || typeof definition.type !== 'string' || !definition.type.trim()) {
            throw new TypeError('Element definition requires a non-empty type.');
        }
        if (this.definitions.has(definition.type)) {
            throw new Error(`Element type already registered: ${definition.type}`);
        }
        // Every style control that targets a named part must resolve to a declared selector.
        const selectors = definition.selectors || {};
        for (const control of definition.controls || []) {
            if (control.part && control.part !== 'root' && !selectors[control.part]) {
                throw new TypeError(`Element "${definition.type}" control "${control.name}" targets unknown part "${control.part}" — declare it in selectors.`);
            }
        }
        const controls = [...(definition.controls || [])];
        // Re-registering a curated definition must not add the shared controls twice.
        const present = new Set(controls.map((control) => control.name));
        if (definition.interactive !== false && !definition.internal) controls.push(...INTERACTION_CONTROLS.filter((control) => !present.has(control.name)));
        if (!definition.internal) {
            const declaredNames = new Set(controls.map((control) => control.name));
            const layer = [...LAYER_CONTROLS, ...(TEXT_TYPES.has(definition.type) ? TEXT_LAYER_CONTROLS : [])];
            if (definition.layerControls !== false) layer.forEach((control) => { if (!declaredNames.has(control.name)) { controls.push(control); declaredNames.add(control.name); } });
            IDENTITY_CONTROLS.forEach((control) => { if (!declaredNames.has(control.name)) controls.push(control); });
        }
        this.definitions.set(definition.type, Object.freeze({
            title: definition.type,
            icon: 'widgets',
            category: 'Basic',
            keywords: [],
            controls: [],
            acceptsChildren: false,
            ...definition,
            controls,
        }));
        return this;
    }

    unregister(type) { this.definitions.delete(type); }
    has(type) { return this.definitions.has(type); }
    get(type) {
        const definition = this.definitions.get(type);
        if (!definition) throw new Error(`Unknown element type: ${type}`);
        return definition;
    }
    list() { return [...this.definitions.values()]; }

    create(type, overrides = {}) {
        const definition = this.get(type);
        if (overrides.settings) overrides = { ...overrides, ...liftStyleSettings(definition, overrides.settings, overrides.styles || {}) };
        const defaults = typeof definition.defaults === 'function' ? definition.defaults() : (definition.defaults || {});
        const authored = normalizeStyles(overrides.styles || {});
        const merged = mergeStyles(emptyStyles(), { ...(defaults.styles || {}), ...(overrides.styles || {}) });
        return {
            id: overrides.id || crypto.randomUUID(),
            type,
            settings: { ...(clone(defaults.settings) || {}), ...(clone(overrides.settings) || {}) },
            styles: yieldSizeFloors(merged, { authored, defaults: normalizeStyles(defaults.styles || {}) }),
            ...(definition.acceptsChildren ? { children: clone(overrides.children || defaults.children || []) } : {}),
        };
    }

    accepts(parent, child) {
        const parentDefinition = this.get(parent.type);
        const childDefinition = this.get(child.type);
        if (!parentDefinition.acceptsChildren) return false;
        if (typeof parentDefinition.acceptsChild === 'function' && !parentDefinition.acceptsChild(parent, child, childDefinition)) return false;
        if (typeof childDefinition.canBeChildOf === 'function' && !childDefinition.canBeChildOf(child, parent, parentDefinition)) return false;
        return true;
    }
}
