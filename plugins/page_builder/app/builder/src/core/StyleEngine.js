import { masonryRules } from './masonry.js';
import { isComponentStateKey, stateNameFromKey, elementStateNames } from './states.js';
import { EASING_CSS_PATTERN } from './easing.js';
import { normalizeMotionGroup, effectiveMotion } from './motionGroups.js';

const STATE_PSEUDOS = { hover: 'hover', focus: 'focus', active: 'active' };
const STATE_ORDER = ['base', 'hover', 'focus', 'active'];
// Component states compile to an attribute selector on the element that carries the state, so
// `.ink-el-<id>[data-ink-state="open"] .ink-el-tab-panel` styles a part while the element is open.
const componentStateSelector = (state) => `[data-ink-state="${stateNameFromKey(state).replace(/["\\]/g, '')}"]`;
const DEVICE_WIDTHS = { desktop: null, tablet: 'tablet', mobile: 'mobile' };
import { usedFonts, fontImportUrl, customFontFaces } from './fonts.js';
import { designSystemCss, normalizeTokens } from './designTokens.js';
import { parseColour, surfaceCss, surfaceOf } from './surfaceContext.js';
import { pageTransitionCss, sharedTransitionName } from './pageTransitions.js';
import { filterCss, RADIUS_WORDS } from './styleValues.js';

const blurValue = (value) => {
    const size = value && typeof value === 'object' ? Number(value.size) : Number.parseFloat(value);
    return Number.isFinite(size) && size > 0 ? `blur(${size}px)` : 'none';
};
// Layer properties that compile to more than one declaration (see ElementRegistry LAYER_CONTROLS).
// An element's own styleMap entry for the same name still wins.
const CLIP_SHAPES = {
    circle: 'circle(50% at 50% 50%)', ellipse: 'ellipse(50% 50% at 50% 50%)', pill: 'inset(0 round 9999px)',
    triangle: 'polygon(50% 0, 100% 100%, 0 100%)', diamond: 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)',
    hexagon: 'polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)', arch: 'inset(0 round 50% 50% 0 0 / 30% 30% 0 0)',
    slant: 'polygon(0 0, 100% 0, 100% 88%, 0 100%)', ticket: 'polygon(0 0, 100% 0, 100% 40%, 96% 50%, 100% 60%, 100% 100%, 0 100%, 0 60%, 4% 50%, 0 40%)',
};
const MASK_FADES = {
    bottom: 'linear-gradient(to bottom, #000 60%, transparent)', top: 'linear-gradient(to top, #000 60%, transparent)',
    sides: 'linear-gradient(to right, transparent, #000 15%, #000 85%, transparent)',
    edges: 'radial-gradient(closest-side, #000 70%, transparent)', radial: 'radial-gradient(circle at 50% 40%, #000 30%, transparent 75%)',
};
const TEXT_FILLS = {
    accent: 'linear-gradient(90deg, var(--ink-t-accent, #6750ff), var(--ink-t-text, #111827))',
    sunset: 'linear-gradient(90deg, #ff7a18, #ff3d77 55%, #7c3aed)', ocean: 'linear-gradient(90deg, #0ea5e9, #6366f1)',
    aurora: 'linear-gradient(90deg, #22d3ee, #a78bfa 50%, #f472b6)', mono: 'linear-gradient(180deg, #ffffff, #9ca3af)',
};
const LAYER_STYLE_MAP = {
    display: (value) => ({ display: value === 'masonry' ? 'block' : value }),
    'masonry-columns': () => ({}),
    'shared-name': (value) => { const name = sharedTransitionName(value); return name ? { 'view-transition-name': name } : {}; },
    'clip-shape': (value) => ({ 'clip-path': CLIP_SHAPES[value] || 'none' }),
    'mask-fade': (value) => (MASK_FADES[value] ? { 'mask-image': MASK_FADES[value], '-webkit-mask-image': MASK_FADES[value] } : { 'mask-image': 'none', '-webkit-mask-image': 'none' }),
    'text-fill': (value) => (TEXT_FILLS[value]
        ? { 'background-image': TEXT_FILLS[value], '-webkit-background-clip': 'text', 'background-clip': 'text', '-webkit-text-fill-color': 'transparent', color: 'transparent' }
        : { '-webkit-text-fill-color': 'currentcolor' }),
    'backdrop-blur': (value) => ({ 'backdrop-filter': blurValue(value), '-webkit-backdrop-filter': blurValue(value) }),
    'line-clamp': (value) => {
        const lines = Math.round(Number(value));
        if (!Number.isFinite(lines) || lines <= 0) return { '-webkit-line-clamp': 'unset', overflow: 'visible' };
        return { display: '-webkit-box', '-webkit-box-orient': 'vertical', '-webkit-line-clamp': String(lines), 'line-clamp': String(lines), overflow: 'hidden' };
    },
};
import { DEFAULT_THEME_COLORS, DEFAULT_THEME_TYPOGRAPHY, DEFAULT_THEME_SPACING } from './themeDefaults.js';
import { isRecord, previewValue, shapeOf, sizeCss, toSize } from './styleValues.js';

export default class StyleEngine {
    constructor({ registry, responsive, events } = {}) {
        this.registry = registry;
        this.responsive = responsive;
        this.events = events;
        // Declarations the compiler could not express as CSS. The audit surfaces them, because a
        // dropped value is invisible in the canvas and only shows up as "the design did not apply".
        this.diagnostics = [];
    }

    // Prefixing with the canvas root gives authored values stable precedence over base component
    // styles. The generated sheet is appended after the canvas vocabulary, so source order keeps
    // explicit element data authoritative.
    selector(id, suffix = '') { return `.ink-canvas-root .ink-el-${CSS.escape(id)}${suffix}`; }

    // Cached map of controlName -> { part, property } for each element type (built from element controls).
    controlMeta(definition) {
        if (!this._metaCache) this._metaCache = new Map();
        if (this._metaCache.has(definition.type)) return this._metaCache.get(definition.type);
        const meta = new Map();
        for (const control of definition.controls || []) {
            if (control.part || control.property) meta.set(control.name, { part: control.part || 'root', property: control.property || control.name });
        }
        this._metaCache.set(definition.type, meta);
        return meta;
    }

    // Resolve a named element part to a descendant selector suffix ('' for the root).
    // Returns null when the part is not declared — the style control is dropped with a warning.
    partSelector(definition, part) {
        if (!part || part === 'root') return '';
        const selector = (definition.selectors || {})[part];
        if (!selector) { console.error(`[Ink Builder] element "${definition.type}" has no part selector for "${part}"; style dropped`); return null; }
        // A pseudo-element part (`::before`) belongs to the element itself, not a descendant.
        return selector.startsWith(':') ? selector : ` ${selector}`;
    }

    value(value) {
        if (Array.isArray(value)) return value.map((item) => this.value(item)).filter(Boolean).join(', ');
        // `{ value, unit }` is the CSS-native spelling of the canonical `{ size, unit }`. Normalizing
        // it here means a payload that says "7px" renders as 7px instead of falling back to whatever
        // the element's default size was.
        if (isRecord(value) && !Object.hasOwn(value, 'size') && shapeOf(value) === 'size') {
            const converted = sizeCss(value);
            if (converted) return converted;
        }
        // Shadow records also have a blur field. They must reach the x/y branch below;
        // only a record without positional axes is a CSS-filter control value.
        if (value && typeof value === 'object' && !('x' in value || 'y' in value) && ['blur', 'brightness', 'contrast', 'saturate', 'hue'].some((key) => key in value)) return filterCss(value);
        if (value && typeof value === 'object' && 'strokeWidth' in value) return `${Number(value.strokeWidth) || 0}${value.unit || 'px'} ${value.color || 'currentColor'}`;
        if (value && typeof value === 'object' && 'size' in value) return sizeCss(value);
        if (value && typeof value === 'object' && ['top', 'right', 'bottom', 'left'].some((side) => side in value)) {
            const unit = value.unit || 'px';
            // A side may be a number in the record's unit, or a CSS word/length of its own ("auto",
            // "10%"): margin: { left: 'auto', right: 'auto' } is how a block centres itself.
            return ['top', 'right', 'bottom', 'left'].map((side) => {
                const raw = value[side];
                if (typeof raw === 'string' && raw.trim() && !Number.isFinite(Number(raw))) return /^(auto|inherit|0)$|^-?[\d.]+(px|%|em|rem|vh|vw|ch)$/.test(raw.trim()) ? raw.trim() : '0';
                return `${Number(raw) || 0}${unit}`;
            }).join(' ');
        }
        if (value && typeof value === 'object' && ('row' in value || 'column' in value)) {
            const unit = value.unit || 'px'; return `${Number(value.row) || 0}${unit} ${Number(value.column) || 0}${unit}`;
        }
        if (value && typeof value === 'object' && ('x' in value || 'y' in value)) {
            const unit = value.unit || 'px';
            return `${value.inset ? 'inset ' : ''}${Number(value.x) || 0}${unit} ${Number(value.y) || 0}${unit} ${Number(value.blur) || 0}${unit} ${Number(value.spread) || 0}${unit} ${value.color || 'rgba(0,0,0,.25)'}`;
        }
        if (value && typeof value === 'object' && ('style' in value || 'width' in value)) {
            const width = typeof value.width === 'object' ? this.value(value.width) : `${Number(value.width) || 0}${value.unit || 'px'}`;
            return `${width} ${value.style || 'solid'} ${value.color || 'currentColor'}`;
        }
        // An object the compiler cannot express is dropped by `declarations` and reported there.
        // Stringifying it would publish "[object Object]" as a real declaration.
        return isRecord(value) ? null : value;
    }

    declarations(values = {}, context = null) {
        // An element's default fill is a longhand (background-color); an author's fill is often the
        // shorthand. Writing the longhand first lets the shorthand win, as the author intended.
        const entries = Object.entries(values);
        if ('background' in values && 'background-color' in values) entries.sort(([a], [b]) => (a === 'background-color' ? -1 : b === 'background-color' ? 1 : 0));
        return entries
            .filter(([, value]) => value !== null && value !== undefined && value !== '')
            .map(([property, value]) => {
                const css = property === 'background-image' && typeof value === 'string' && value && !/^(url|linear-gradient|radial-gradient)/.test(value)
                    ? `url("${value.replaceAll('"', '\\"')}")`
                    : property === 'border-radius' && typeof value === 'string' && RADIUS_WORDS[value.trim().toLowerCase()]
                        ? RADIUS_WORDS[value.trim().toLowerCase()]
                        : this.value(value);
                if (css === null) { this.reportUnsupported(property, value, context); return ''; }
                return `${property}:${css};`;
            })
            .filter(Boolean)
            .join('');
    }

    // Kept small and bounded: the point is to name the offending property, not to log a page.
    reportUnsupported(property, value, context = null) {
        if (this.diagnostics.length >= 40) return;
        this.diagnostics.push({
            nodeId: context?.id || null,
            type: context?.type || null,
            device: context?.device || null,
            state: context?.state || null,
            property,
            problem: shapeOf(value) === 'unknown' ? 'unrecognized value shape' : 'unrecognized value',
            value: previewValue(value),
        });
    }

    nodeRules(node, context = {}) {
        const definition = this.registry.get(node.type);
        const own = new Set(elementStateNames(definition, node.settings));
        const providers = context.providers || [];
        let variantStyled = false;
        const map = definition.styleMap || {};
        const meta = this.controlMeta(definition);
        let css = '';
        for (const device of ['desktop', 'tablet', 'mobile']) {
            const deviceStyles = node.styles?.[device] || {};
            const width = DEVICE_WIDTHS[device] ? this.responsive.breakpoints[DEVICE_WIDTHS[device]] : null;
            const declared = Object.keys(deviceStyles).filter((state) => !STATE_ORDER.includes(state) && isComponentStateKey(state)).sort();
            for (const state of [...STATE_ORDER, ...declared]) {
                const settings = deviceStyles[state] || {};
                if (!Object.keys(settings).length) continue;
                const bySelector = new Map();
                Object.entries(settings).forEach(([key, value]) => {
                    if (value === undefined || value === null || value === '') return;
                    const descriptor = map[key] || LAYER_STYLE_MAP[key] || {};
                    const control = meta.get(key) || {};
                    let suffix = descriptor.selector;
                    if (suffix === undefined) {
                        const part = descriptor.part || control.part || 'root';
                        suffix = this.partSelector(definition, part);
                        if (suffix === null) return; // declared part has no selector target
                    }
                    const target = bySelector.get(suffix) || {};
                    if (typeof descriptor === 'function') {
                        const extra = descriptor(value, node) || {};
                        Object.assign(bySelector.get(suffix) || target, extra);
                    } else {
                        target[descriptor.property || control.property || key] = typeof descriptor.transform === 'function' ? descriptor.transform(value, node) : value;
                    }
                    bySelector.set(suffix, target);
                });
                const pseudo = STATE_PSEUDOS[state] ? `:${state}` : (isComponentStateKey(state) ? componentStateSelector(state) : '');
                // A state this layer does not offer itself belongs to the nearest provider above it
                // that does: the layer changes when that provider (a component's root) switches.
                const stateName = isComponentStateKey(state) ? stateNameFromKey(state) : null;
                const provider = stateName && !own.has(stateName) ? providers.find((entry) => entry.names.includes(stateName)) : null;
                if (stateName) variantStyled = true;
                bySelector.forEach((values, selector) => {
                    const declarations = this.declarations(values, { id: node.id, type: node.type, device, state });
                    if (!declarations) return;
                    const rule = provider
                        ? `${this.selector(provider.id, pseudo)} .ink-el-${CSS.escape(node.id)}${selector}{${declarations}}`
                        : `${this.selector(node.id, `${pseudo}${selector}`)}{${declarations}}`;
                    css += width ? `@media(max-width:${width}px){${rule}}` : rule;
                });
            }
        }
        // Layers that change between variants ease into the new one, as Framer's do, unless the
        // author set their own transition. Never for people who asked for less motion.
        const authored = ['desktop', 'tablet', 'mobile'].some((device) => node.styles?.[device]?.base?.transition);
        if (variantStyled && !authored) {
            css += `${this.selector(node.id)}{transition-property:opacity,transform,translate,scale,rotate,background-color,color,border-color,box-shadow,filter,width,height,max-height,padding,gap,border-radius;transition-duration:var(--ink-variant-duration,.35s);transition-timing-function:cubic-bezier(.22,1,.36,1)}@media(prefers-reduced-motion:reduce){${this.selector(node.id)}{transition:none}}`;
        }
        return css;
    }

    // A few elements (Shader) lay their children out in an inner part, not on the element itself.
    layoutHost(node) {
        const definition = this.registry.get(node.type);
        return this.partSelector(definition, definition?.styleMap?.display?.part) || '';
    }

    // Layers in a row may shrink, but one-line text and strips made to run past their frame (tickers)
    // must not: squeezed, their words are drawn on top of each other.
    keepWidthRule(node, context) {
        const base = node.styles?.desktop?.base || {};
        if (base['flex-shrink'] != null || base.flex != null) return '';
        const oneLine = base['white-space'] === 'nowrap' && !base['text-overflow'] && base.overflow !== 'hidden';
        return oneLine || context.strip || base.width === 'max-content' ? `${this.selector(node.id)}{flex-shrink:0}` : '';
    }

    // Sticky is a plain layout capability: any layer can pin inside its scroll container. It is
    // what makes a pinned scroll timeline composable by hand -- a tall group section whose stage
    // is sticky -- without ever restructuring the editable tree.
    stickyRules(node) {
        const sticky = node.settings?.sticky;
        if (!sticky || sticky.enabled === false) return '';
        const top = Number(sticky.top);
        const bottom = Number(sticky.bottom);
        const zIndex = Number(sticky.zIndex);
        const declarations = [
            'position:sticky',
            `top:${Number.isFinite(top) ? top : 0}px`,
            Number.isFinite(bottom) ? `bottom:${bottom}px` : '',
            `z-index:${Number.isFinite(zIndex) ? Math.round(zIndex) : 10}`,
        ].filter(Boolean).join(';');
        return `${this.selector(node.id)}{${declarations}}`;
    }

    // A pinned motion group reserves the scroll distance its timeline needs; the shared scroll
    // runtime then scrubs the stage's children across that distance. CSS-only, so Design mode and
    // published output share one geometry.
    pinRules(node) {
        const group = normalizeMotionGroup(node.settings?.motionGroup);
        if (!group?.pin?.enabled) return '';
        const distance = group.pin.distance;
        return `${this.selector(node.id)}{position:relative;min-height:calc(100vh + ${distance}vh)}${this.selector(node.id)} > [data-ink-children]{position:sticky;top:0}`;
    }

    // Motion for one layer. `context` carries the parent's group (and the parent's selector and
    // the layer's index) so a group can share its trigger and stagger across siblings without any
    // element losing its own editable keyframes.
    motionRules(node, context = {}) {
        const motion = effectiveMotion(node.settings?.motion, context.group, context.index || 0);
        if (!motion || !Array.isArray(motion.keyframes) || motion.keyframes.length < 2) return '';
        if (['scroll', 'enter'].includes(motion.trigger)) return ''; // Shared runtime controls progress.
        const safeId = String(node.id).replace(/[^a-zA-Z0-9_-]/g, '_');
        const name = `ink-motion-${safeId}`;
        const allowed = new Set(['transform', 'opacity', 'filter', 'clip-path', 'background-color', 'color']);
        const frames = motion.keyframes.map((frame, index) => {
            const offset = Number.isFinite(Number(frame.offset)) ? Math.max(0, Math.min(1, Number(frame.offset))) : index / Math.max(1, motion.keyframes.length - 1);
            const declarations = Object.entries(frame)
                .filter(([property, value]) => property !== 'offset' && allowed.has(property) && value !== null && value !== undefined && value !== '')
                .map(([property, value]) => `${property}:${String(value).replace(/[{}]/g, '')};`).join('');
            return `${Math.round(offset * 10000) / 100}%{${declarations}}`;
        }).join('');
        if (!frames) return '';
        const duration = Math.max(1, Number(motion.duration) || 800);
        const delay = Number(motion.delay) || 0;
        const iterations = motion.iterations === 'infinite' ? 'infinite' : Math.max(1, Number(motion.iterations) || 1);
        const easing = EASING_CSS_PATTERN.test(String(motion.easing || '').trim()) ? String(motion.easing).trim() : 'ease';
        const direction = ['normal', 'reverse', 'alternate', 'alternate-reverse'].includes(motion.direction) ? motion.direction : 'normal';
        // A group hover plays every child when the *group* is hovered -- this is what makes an
        // unfold card work, and it is the difference between real choreography and a per-layer
        // hover effect that only fires on the exact pixels under the cursor.
        const grouped = context.group && context.group.trigger === 'hover' && context.groupSelector;
        const target = grouped ? `${context.groupSelector}:hover ${this.selector(node.id)}` : `${this.selector(node.id)}${motion.trigger === 'hover' ? ':hover' : ''}`;
        return `@keyframes ${name}{${frames}}body:not(.ink-builder-design) ${target}{animation:${name} ${duration}ms ${easing} ${delay}ms ${iterations} ${direction} both;transform-style:preserve-3d}@media(prefers-reduced-motion:reduce){${this.selector(node.id)}{animation:none!important}}`;
    }

    compile(document) {
        this.diagnostics = [];
        const settings = document.data.settings || {};
        const theme = settings.theme || {};
        const colors = Object.fromEntries(Object.entries(DEFAULT_THEME_COLORS).map(([key, fallback]) => [key, theme.colors?.[key] || `var(--ink-site-color-${key},${fallback})`]));
        const typography = { ...DEFAULT_THEME_TYPOGRAPHY, ...(theme.typography || {}) };
        const spacing = { ...DEFAULT_THEME_SPACING, ...(theme.spacing || {}) };
        let css = `:root{--ink-color-primary:${colors.primary};--ink-color-secondary:${colors.secondary};--ink-color-text:${colors.text};--ink-color-accent:${colors.accent};--ink-content-width:${theme.spacing?.contentWidth ? `${Number(spacing.contentWidth)}px` : `var(--ink-site-content-width,${DEFAULT_THEME_SPACING.contentWidth}px)`};--ink-page-gutter:${theme.spacing?.pageGutter != null ? `${Number(spacing.pageGutter) || 0}px` : `var(--ink-site-page-gutter,${DEFAULT_THEME_SPACING.pageGutter}px)`};--ink-section-gap:${theme.spacing?.sectionGap != null ? `${Number(spacing.sectionGap) || 0}px` : `var(--ink-site-section-gap,${DEFAULT_THEME_SPACING.sectionGap}px)`}}body{background:${settings.backgroundColor || '#ffffff'};color:var(--ink-color-text);font-family:${theme.typography?.fontFamily || `var(--ink-site-font-family,${DEFAULT_THEME_TYPOGRAPHY.fontFamily})`};font-size:${theme.typography?.baseSize ? `${Number(typography.baseSize)}px` : `var(--ink-site-base-size,${DEFAULT_THEME_TYPOGRAPHY.baseSize}px)`};line-height:${theme.typography?.lineHeight || `var(--ink-site-line-height,${DEFAULT_THEME_TYPOGRAPHY.lineHeight})`}}.ink-canvas-root{display:flex;flex-direction:column;gap:var(--ink-section-gap);padding-inline:var(--ink-page-gutter);color:inherit}`;
        // Token variables + section vocabulary, for pages that opted into the design system. Ahead of
        // node rules, so a node's own style always wins over the shared vocabulary.
        css += designSystemCss(settings);
        css += pageTransitionCss(settings);
        const tokens = settings.designTokens ? normalizeTokens(settings.designTokens).colors : null;
        const page = tokens && (parseColour(settings.backgroundColor, tokens) || parseColour(tokens.background, tokens));
        const visit = (node, context = {}) => {
            css += this.nodeRules(node, context);
            css += this.keepWidthRule(node, context);
            css += masonryRules(this.selector(node.id, this.layoutHost(node)), node.styles, this.responsive.breakpoints, (value) => this.value(value));
            const painted = tokens ? surfaceOf(node, tokens, context.surface) : null;
            if (painted) css += surfaceCss(this.selector(node.id), node, painted, tokens);
            const surface = painted || context.surface;
            const strip = node.styles?.desktop?.base?.width === 'max-content';
            css += this.stickyRules(node);
            css += this.pinRules(node);
            css += this.motionRules(node, context);
            // A group on this node orchestrates its own children; grandchildren inherit nothing, so
            // nesting a group inside a group stays explicit and each timeline has one owner.
            const group = normalizeMotionGroup(node.settings?.motionGroup);
            const children = node.children || [];
            const names = elementStateNames(this.registry.get(node.type), node.settings);
            const providers = names.length ? [{ id: node.id, names }, ...(context.providers || [])] : (context.providers || []);
            children.forEach((child, index) => visit(child, { ...(group ? { group, index, groupSelector: this.selector(node.id) } : {}), providers, surface, strip }));
        };
        document.data.children.forEach((node) => visit(node, { surface: page || { r: 255, g: 255, b: 255, a: 1 } }));
        css += document.data.settings.customCss || '';
        // Google Fonts: @import must be the first rules in the stylesheet so the font survives
        // published output (the body keeps this style tag; the head is dropped).
        const fonts = usedFonts(document);
        css = customFontFaces(document) + css;
        if (fonts.length) css = fonts.map((family) => `@import url('${fontImportUrl(family)}');`).join('') + css;
        return css;
    }

    mount(targetDocument, document) {
        let style = targetDocument.getElementById('ink-builder-v2-styles');
        if (!style) { style = targetDocument.createElement('style'); style.id = 'ink-builder-v2-styles'; targetDocument.head.appendChild(style); }
        style.textContent = this.compile(document);
        // Load used Google Fonts into the editor iframe so live editing shows them immediately.
        const fonts = usedFonts(document);
        const existing = targetDocument.querySelectorAll('link[data-ink-google-font]');
        const loaded = new Set();
        existing.forEach((link) => { loaded.add(link.dataset.inkFont); link.remove(); });
        fonts.forEach((family) => {
            if (loaded.has(family)) return;
            const link = targetDocument.createElement('link');
            link.rel = 'stylesheet'; link.dataset.inkGoogleFont = ''; link.dataset.inkFont = family;
            link.href = fontImportUrl(family);
            targetDocument.head.appendChild(link);
        });
        return style;
    }
}
