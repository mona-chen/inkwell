import { categoryRank } from './elementCatalog.js';
import { pickMedia, uploadMedia } from './MediaPicker.js';
import { resolveLocation } from './StyleValueModel.js';
import { elementStateNames, elementStateLabels, stateKey, normalizeStateList, normalizeStateName, isValidStateName, initialState, stateProvidersAbove } from './states.js';
import { RichTextAdapter } from './RichTextAdapter.js';
import { availableFonts } from './fonts.js';
import { PAGE_TRANSITIONS, normalizePageTransition } from './pageTransitions.js';
import { renderIcon } from './icons.js';
import { lucideName } from './editorIcons.js';
import { DEFAULT_THEME_COLORS, DEFAULT_THEME_TYPOGRAPHY } from './themeDefaults.js';
import { listArchetypes } from './sectionArchetypes.js';
import { SECTION_ICONS } from './editorIcons.js';
import { THEME_PRESETS, applyDesignTokens, presetTokens, tokenVariables } from './designTokens.js';
import { isArchetypeHidden, isElementHidden } from './clientConfig.js';
import { layerName } from './layerNames.js';
import { instancesOf, listComponents } from './components.js';

const instancesCount = (document, componentId) => instancesOf(document, componentId).length;

const labelFor = (option) => typeof option === 'object' ? option.label : String(option).replace(/-/g, ' ');
const valueFor = (option) => typeof option === 'object' ? option.value : option;

// The inspector's information architecture. An author thinks in a handful of groups — how big is
// it, what does it look like, how does it behave — not in CSS property buckets. Every section is
// assigned to a group here, so element definitions keep declaring sections without deciding where
// those sections live in the panel.
const SECTION_GROUPS = [
    { key: 'content', label: 'Content' },
    { key: 'layout', label: 'Layout' },
    { key: 'typography', label: 'Typography' },
    { key: 'appearance', label: 'Appearance' },
    { key: 'transform', label: 'Transform' },
    { key: 'responsive', label: 'Responsive' },
    { key: 'component', label: 'Component' },
    { key: 'interaction', label: 'Interaction' },
    { key: 'motion', label: 'Motion' },
    { key: 'data', label: 'Data' },
    { key: 'advanced', label: 'Advanced' },
];
const SECTION_GROUP_ORDER = SECTION_GROUPS.map((group) => group.key);
const SECTION_GROUP_OF = {
    Layout: 'layout', Container: 'layout', Frame: 'layout', Grid: 'layout', Spacing: 'layout',
    Positioning: 'layout', Position: 'layout', 'Flex item': 'layout', 'Grid item': 'layout', Sizing: 'layout',
    Alignment: 'layout', Overflow: 'layout', 'Image sizing': 'layout',
    Typography: 'typography', Text: 'typography', Heading: 'typography', Title: 'typography',
    Caption: 'typography', Font: 'typography', 'Text shadow': 'typography',
    Appearance: 'appearance', Fill: 'appearance', Background: 'appearance', Gradient: 'appearance',
    Stroke: 'appearance', Border: 'appearance', Effects: 'appearance', Shadow: 'appearance',
    Overlay: 'appearance', Decorations: 'appearance', 'Shape divider': 'appearance',
    Filter: 'appearance', Depth: 'appearance', Surface: 'appearance',
    Transform: 'transform', 'Vector editing': 'transform',
    Constraints: 'responsive', Responsive: 'responsive', Visibility: 'responsive', Hide: 'responsive',
    Semantics: 'advanced', Reference: 'advanced', Attributes: 'advanced', Accessibility: 'advanced',
    'Custom attributes': 'advanced', 'Additional Options': 'advanced', Code: 'advanced', HTML: 'advanced',
    States: 'component', 'Component states': 'component',
    // `Link` is deliberately absent: the destination is content and the styling is style, so the
    // section follows its tab instead of pushing a link's colour into the behaviour group.
    Interaction: 'interaction', Anchor: 'interaction', Actions: 'interaction',
    Motion: 'motion', Animation: 'motion', 'Exit animation': 'motion', Sticky: 'motion',
    Data: 'data',
};
// Anything an element type invents for itself (a counter's Numbers, a map's Tiles) stays next to
// the content it describes instead of being pushed into a generic bucket.
const GROUP_FOR_TAB = { content: 'content', style: 'appearance', advanced: 'advanced' };
// Only the groups an author reaches for constantly start expanded; everything else is one row.
const OPEN_GROUPS = {
    all: ['content', 'layout', 'typography', 'appearance'],
    content: ['content'],
    style: ['layout', 'appearance'],
    advanced: ['advanced'],
};
const groupForSection = (section, tab) => SECTION_GROUP_OF[section] || GROUP_FOR_TAB[tab] || 'appearance';

// Capture the identity + value of the control input the user is actively editing, so a live
// document:update re-render can hand the keyboard back to the same control instead of dropping
// it and scrolling the panel to the top.
const captureFocusState = (body) => {
    const el = body?.ownerDocument?.activeElement;
    if (!el || !body?.contains(el)) return null;
    const row = el.closest?.('.ink-v2-control[data-ink-control]');
    if (!row) return null;
    const control = row.dataset.inkControl;
    const section = row.closest?.('details[data-section]')?.dataset.section || '';
    const value = (el.value !== undefined && el.value !== null) ? String(el.value) : null;
    const caret = (el.selectionStart != null) ? el.selectionStart : null;
    return { control, section, value, caret, type: el.type, index: [...row.querySelectorAll('input, select, textarea')].indexOf(el) };
};

const restoreFocusState = (body, state) => {
    if (!state?.control) return;
    let row = body.querySelector(`.ink-v2-control[data-ink-control="${CSS.escape(state.control)}"]`);
    if (!row && state.section) {
        const sectionEl = body.querySelector(`details[data-section="${CSS.escape(state.section)}"]`);
        if (sectionEl) sectionEl.open = true;
    }
    if (!row) return;
    // Reveal the control before focusing it: a re-render rebuilds the panel from the current group
    // state, and a control inside a collapsed group cannot take focus.
    for (let node = row.closest('details'); node; node = node.parentElement?.closest('details')) node.open = true;
    const input = row.querySelectorAll('input, select, textarea')[state.index || 0];
    if (!input || (state.value !== null && String(input.value) !== state.value)) return;
    input.focus();
    if (state.caret != null && typeof input.setSelectionRange === 'function') { try { input.setSelectionRange(state.caret, state.caret); } catch (_) {} }
};


export default class PanelManager {
    constructor({ runtime, container, role = 'main' } = {}) {
        this.runtime = runtime;
        this.container = container;
        this.role = role; // 'main' (left panel: elements/site/history) | 'settings' | 'navigator' (Navigator window)
        this.route = role === 'settings' ? 'settings' : role === 'navigator' ? 'navigator' : 'elements';
        this.activeTab = 'all';
        this.openSections = new Map();
        this.activeState = 'base'; // the inspector's one state selector: 'base' | 'hover' | 'focus' | 'state:open'
        this.openGroups = new Map();
        this.shapeDividerSides = new Map();
        // Opening the library from a container establishes an insertion context. Keep it
        // while the user adds several children; selecting the first inserted child must not
        // silently send the next element back to the document root.
        this.insertionParentId = null;
        // Navigator branches are closed by default. Persist only the smaller, intentional set
        // of branches the user opened, matching layer panels in design tools.
        this.expandedNodes = new Set();
        try { const saved = JSON.parse(localStorage.getItem('inkwell_builder_nav_expanded') || '[]'); if (Array.isArray(saved)) this.expandedNodes = new Set(saved); } catch (_) {}
        this.navigatorDragId = null;
        // Per-control tools: a copied value to paste onto another layer, and the text typed into the
        // panel's own search field.
        this.controlClipboard = null;
        this.controlFilter = '';
        // Which layer the author expanded the full ancestor trail for; a new selection folds it back.
        this.pathExpandedFor = null;
        this.unsubscribers = [];
        this.abort = new AbortController();
        this.renderAbort = new AbortController();
    }

    mount() {
        this.container.classList.add('ink-v2-panel');
        if (this.role === 'settings') this.unsubscribers.push(this.runtime.events.on('selection:change', () => this.render()));
        if (this.role === 'settings') this.unsubscribers.push(this.runtime.events.on('document:update', () => this.render()));
        if (this.role === 'settings') this.unsubscribers.push(this.runtime.events.on('element:position-preview', ({ id, values }) => {
            if (id !== this.runtime.selection.selectedId) return;
            Object.entries(values || {}).forEach(([side, value]) => {
                const field = this.container.querySelector(`.ink-v2-position-pins [data-side="${side}"]`);
                const input = field?.querySelector('input'); const unit = field?.querySelector('select');
                if (input) input.value = value?.size ?? '';
                if (unit && value?.unit) unit.value = value.unit;
            });
        }));
        if (this.role === 'navigator') this.unsubscribers.push(this.runtime.events.on('selection:change', () => { this.revealNavigatorSelection(); this.render(); }));
        if (this.role !== 'settings') this.unsubscribers.push(this.runtime.events.on('document:update', () => this.render()));
        this.unsubscribers.push(this.runtime.events.on('document:settings', () => { if (this.route === 'site') this.render(); }));
        this.unsubscribers.push(this.runtime.events.on('history:change', () => { if (this.route === 'history') this.render(); }));
        this.unsubscribers.push(this.runtime.events.on('responsive:change', () => this.render()));
        if (this.role === 'navigator') {
            this.unsubscribers.push(this.runtime.events.on('navigator:expansion', ({ source, ids }) => { if (source !== this) { this.expandedNodes = new Set(ids); this.render(); } }));
            this.unsubscribers.push(this.runtime.events.on('document:insert', () => this.render()));
            this.unsubscribers.push(this.runtime.events.on('document:remove', () => this.render()));
            this.unsubscribers.push(this.runtime.events.on('document:move', () => this.render()));
            this.unsubscribers.push(this.runtime.events.on('document:replace', () => this.render()));
        }
        this.unsubscribers.push(this.runtime.events.on('library:open', ({ parentId = null } = {}) => {
            if (this.role !== 'main') return;
            this.insertionParentId = parentId;
            this.route = 'elements';
            this.render();
        }));
        document.addEventListener('click', () => this.closeNavigatorMenu(), { signal: this.abort.signal });
        this.render();
        return this;
    }

    // Compact per-screen title bar (back/close + title) for the routed main panel.
    screenTitle(title, icon, { back = false } = {}) {
        const header = document.createElement('header');
        header.className = 'ink-v2-screen-title';
        if (back) {
            const backButton = document.createElement('button');
            backButton.type = 'button'; backButton.className = 'ink-v2-screen-back'; backButton.setAttribute('aria-label', 'Back to elements');
            backButton.innerHTML = '<span class="material-symbols-rounded">arrow_back</span>';
            backButton.addEventListener('click', () => { this.route = 'elements'; this.render(); });
            header.appendChild(backButton);
        }
        const glyph = document.createElement('span'); glyph.className = 'ink-v2-screen-icon material-symbols-rounded'; glyph.textContent = icon;
        const strong = document.createElement('strong'); strong.textContent = title;
        header.append(glyph, strong);
        return header;
    }

    render({ preserveScroll = true, restoreFocus = true } = {}) {
        if (this.scrubbing) return;
        // A live control edit (type/click in Scale, Radius, Rotate, …) fires document:update,
        // which re-runs render() and would otherwise wipe the scroll container (replaceChildren)
        // and jolt the panel back to the top. Capture the previous scroll position and the
        // focused control's identity + value first, then re-apply them after the rebuild so
        // editing deep in the Advanced tab stays put and the control keeps the keyboard.
        const priorBody = this.container.querySelector('.ink-v2-panel-body');
        const priorScrollTop = preserveScroll ? priorBody?.scrollTop || 0 : 0;
        const priorFocus = restoreFocus ? captureFocusState(priorBody) : null;
        this.renderAbort.abort(); this.renderAbort = new AbortController();
        this.container.replaceChildren();
        const body = document.createElement('div');
        body.className = 'ink-v2-panel-body';
        if (this.route === 'elements') body.appendChild(this.renderLibrary());
        if (this.route === 'settings') body.appendChild(this.renderSettings());
        if (this.route === 'navigator') body.appendChild(this.renderNavigator());
        if (this.route === 'site') body.appendChild(this.renderSiteSettings());
        if (this.route === 'history') body.appendChild(this.renderHistory());
        this.container.appendChild(body);
        if (preserveScroll && priorBody) body.scrollTop = priorScrollTop;
        if (restoreFocus && priorFocus) restoreFocusState(body, priorFocus);
    }


    renderSiteSettings() {
        const settings = this.runtime.document.data.settings;
        const theme = settings.theme || {};
        const inherited = this.runtime.siteStyleDefaults || {};
        const wrapper = document.createElement('div'); wrapper.className = 'ink-v2-site-settings';
        wrapper.appendChild(this.screenTitle('Page & theme', 'tune', { back: true }));
        const section = (title) => { const el = document.createElement('section'); el.className = 'ink-v2-control-section'; el.innerHTML = `<h3>${title}</h3>`; wrapper.appendChild(el); return el; };
        const field = (host, label, value, type, commit, options = []) => {
            const row = document.createElement('div'); row.className = 'ink-v2-control'; const caption = document.createElement('label'); caption.textContent = label;
            const input = document.createElement(type === 'select' ? 'select' : 'input');
            if (type === 'select') options.forEach((option) => input.add(new Option(option, option))); else input.type = type;
            input.value = value ?? ''; input.addEventListener('change', () => commit(type === 'number' ? Number(input.value) : input.value)); row.append(caption, input); host.appendChild(row);
        };
        const page = section('Page');
        field(page, 'Page title', settings.title, 'text', (value) => this.runtime.updateDocumentSettings({ title: value }, 'Change page title'));
        field(page, 'Canvas background', settings.backgroundColor || '#ffffff', 'color', (value) => this.runtime.updateDocumentSettings({ backgroundColor: value }, 'Change canvas background'));
        // How the site moves between pages. Both pages of a navigation need it, so set it on every
        // page; "Apply to all pages" is not possible from one page's editor.
        const transition = normalizePageTransition(settings.pageTransition);
        const transitionRow = document.createElement('div'); transitionRow.className = 'ink-v2-control';
        const transitionLabel = document.createElement('label'); transitionLabel.textContent = 'Page transition';
        const transitionSelect = document.createElement('select');
        PAGE_TRANSITIONS.forEach((entry) => transitionSelect.add(new Option(entry.label, entry.value)));
        transitionSelect.value = transition.effect;
        transitionSelect.addEventListener('change', () => this.runtime.updateDocumentSettings({ pageTransition: { ...transition, effect: transitionSelect.value } }, 'Change page transition'));
        transitionRow.append(transitionLabel, transitionSelect); page.appendChild(transitionRow);
        if (transition.effect !== 'none') {
            field(page, 'Transition speed (ms)', transition.duration, 'number', (value) => this.runtime.updateDocumentSettings({ pageTransition: normalizePageTransition({ ...transition, duration: value }) }, 'Change page transition speed'));
            const note = document.createElement('p'); note.className = 'ink-v2-control-hint';
            note.textContent = 'Plays when visitors move between pages that both have a transition. Give layers the same Shared transition name (Advanced) on two pages to morph one into the other.';
            page.appendChild(note);
        }
        const siteParts = section('Site parts');
        const findPart = (key) => {
            let match = null;
            const visit = (node) => { if (!match && node.type === 'site-part' && node.settings?.partKey === key) match = node; (node.children || []).forEach(visit); };
            this.runtime.document.data.children.forEach(visit);
            return match;
        };
        ['header', 'footer'].forEach((key) => {
            const part = findPart(key);
            const canonical = this.runtime.siteParts?.[key];
            const button = document.createElement('button'); button.type = 'button'; button.className = 'ink-v2-site-part-action';
            const status = part ? 'Shared part · publish to update the site registry' : canonical ? 'Available globally · add to this page' : 'Create global part';
            button.innerHTML = `<span class="material-symbols-rounded">${key === 'header' ? 'web_asset' : 'bottom_panel'}</span><span><strong>${key[0].toUpperCase()}${key.slice(1)}</strong><small>${status}</small></span><span class="material-symbols-rounded">${part ? 'edit' : 'add'}</span>`;
            // Imported global parts use a display:contents scoping wrapper. Select their first
            // editable child so the canvas can draw a useful outline and expose its native
            // background/layout controls immediately.
            button.addEventListener('click', () => {
                if (part) { this.runtime.selection.select(part.children?.[0]?.id || part.id); return; }
                const overrides = canonical
                    ? { settings: structuredClone(canonical.settings || { partKey: key }), styles: structuredClone(canonical.styles || {}), children: structuredClone(canonical.children || []) }
                    : { settings: { partKey: key }, children: [] };
                const inserted = this.runtime.insert('site-part', { index: key === 'header' ? 0 : this.runtime.document.data.children.length }, overrides);
                this.runtime.siteParts[key] = structuredClone(inserted);
                this.runtime.selection.select(inserted.children?.[0]?.id || inserted.id);
                this.render();
            });
            siteParts.appendChild(button);
        });
        // Design language: the token layer every archetype section reads from. A preset is a starting
        // point, not a lock — the colour/type/shape controls below keep editing the same tokens.
        const design = section('Design language');
        const designNote = document.createElement('p');
        designNote.className = 'ink-v2-control-note';
        designNote.textContent = 'These styles apply to this page. Element styles override them. Shared headers and footers are managed separately.';
        design.appendChild(designNote);
        const inheritButton = document.createElement('button');
        inheritButton.type = 'button'; inheritButton.className = 'ink-v2-action-button';
        inheritButton.textContent = 'Use site colors, typography & spacing';
        inheritButton.title = 'Clear page theme overrides. Element styles and custom CSS are preserved.';
        inheritButton.addEventListener('click', () => {
            this.runtime.updateDocumentSettings({ theme: { colors: {}, typography: {}, spacing: {} } }, 'Use site styles');
            this.render();
        });
        design.appendChild(inheritButton);
        const presets = document.createElement('div');
        presets.className = 'ink-v2-design-presets';
        Object.entries(THEME_PRESETS).forEach(([name, preset]) => {
            const tokens = presetTokens(name);
            const preview = tokenVariables(tokens);
            const button = document.createElement('button');
            button.type = 'button'; button.className = 'ink-v2-design-preset'; button.dataset.inkPreset = name;
            button.title = `Apply the ${preset.label} design language`;
            button.innerHTML = `<span class="ink-v2-design-swatch" style="background:${preview['--ink-t-bg']};border-color:${preview['--ink-t-accent']};color:${preview['--ink-t-text']}">Aa</span><span>${preset.label}</span>`;
            button.addEventListener('click', () => this.applyDesignPreset(name));
            presets.appendChild(button);
        });
        design.appendChild(presets);
        const colors = section('Page colors');
        Object.entries(DEFAULT_THEME_COLORS).forEach(([name, fallback]) => field(colors, name[0].toUpperCase() + name.slice(1), theme.colors?.[name] || inherited[name] || fallback, 'color', (value) => this.updateTheme('colors', name, value)));
        const typography = section('Page typography');
        field(typography, 'Font family', theme.typography?.fontFamily || inherited.fontFamily || DEFAULT_THEME_TYPOGRAPHY.fontFamily, 'select', (value) => this.updateTheme('typography', 'fontFamily', value), ['Inter,ui-sans-serif,system-ui,sans-serif', 'Roboto,Arial,sans-serif', 'Georgia,serif', 'ui-monospace,SFMono-Regular,monospace', ...availableFonts(this.runtime.document)]);
        field(typography, 'Base font size', theme.typography?.baseSize || inherited.baseSize || DEFAULT_THEME_TYPOGRAPHY.baseSize, 'number', (value) => this.updateTheme('typography', 'baseSize', value));
        field(typography, 'Line height', theme.typography?.lineHeight || inherited.lineHeight || DEFAULT_THEME_TYPOGRAPHY.lineHeight, 'number', (value) => this.updateTheme('typography', 'lineHeight', value));
        const customFontSection = section('Custom fonts');
        const customFonts = Array.isArray(settings.customFonts) ? settings.customFonts : [];
        const updateCustomFont = (index, changes) => {
            const next = structuredClone(customFonts);
            next[index] = { ...(next[index] || {}), ...changes };
            this.runtime.updateDocumentSettings({ customFonts: next }, 'Update custom font');
        };
        customFonts.forEach((font, index) => {
            const card = document.createElement('div'); card.className = 'ink-v2-custom-font';
            field(card, 'Family', font.family || '', 'text', (value) => updateCustomFont(index, { family: value }));
            field(card, 'WOFF2 URL', font.url || '', 'url', (value) => updateCustomFont(index, { url: value }));
            field(card, 'Weight', font.weight || '400', 'text', (value) => updateCustomFont(index, { weight: value }));
            field(card, 'Style', font.style || 'normal', 'select', (value) => updateCustomFont(index, { style: value }), ['normal', 'italic', 'oblique']);
            field(card, 'Loading', font.display || 'swap', 'select', (value) => updateCustomFont(index, { display: value }), ['swap', 'block', 'fallback', 'optional', 'auto']);
            const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'ink-v2-custom-font-remove'; remove.textContent = 'Remove font';
            remove.addEventListener('click', () => {
                const next = structuredClone(customFonts); next.splice(index, 1);
                this.runtime.updateDocumentSettings({ customFonts: next }, 'Remove custom font');
            });
            card.appendChild(remove); customFontSection.appendChild(card);
        });
        const addFont = document.createElement('button'); addFont.type = 'button'; addFont.className = 'ink-v2-site-part-action ink-v2-add-custom-font';
        addFont.innerHTML = '<span class="material-symbols-rounded">font_download</span><span><strong>Add custom font</strong><small>Register a WOFF2 file for typography controls and published pages</small></span>';
        addFont.addEventListener('click', () => this.runtime.updateDocumentSettings({ customFonts: [...customFonts, { family: 'Custom font', url: '', weight: '400', style: 'normal', display: 'swap' }] }, 'Add custom font'));
        customFontSection.appendChild(addFont);
        const spacing = section('Layout system');
        field(spacing, 'Content width', theme.spacing?.contentWidth || inherited.contentWidth || 1140, 'number', (value) => this.updateTheme('spacing', 'contentWidth', value));
        field(spacing, 'Page gutter', theme.spacing?.pageGutter ?? inherited.pageGutter ?? 10, 'number', (value) => this.updateTheme('spacing', 'pageGutter', value));
        field(spacing, 'Section gap', theme.spacing?.sectionGap ?? inherited.sectionGap ?? 0, 'number', (value) => this.updateTheme('spacing', 'sectionGap', value));
        const breakpoints = section('Responsive breakpoints');
        field(breakpoints, 'Tablet', settings.breakpoints?.tablet || 1024, 'number', (value) => this.runtime.updateDocumentSettings({ breakpoints: { ...settings.breakpoints, tablet: value } }, 'Change tablet breakpoint'));
        field(breakpoints, 'Mobile', settings.breakpoints?.mobile || 767, 'number', (value) => this.runtime.updateDocumentSettings({ breakpoints: { ...settings.breakpoints, mobile: value } }, 'Change mobile breakpoint'));
        return wrapper;
    }

    // Applying a preset writes the token root block AND the page theme, as one undoable change.
    applyDesignPreset(name) {
        applyDesignTokens({ runtime: this.runtime }, presetTokens(name), { label: `Apply ${THEME_PRESETS[name]?.label || name} theme` });
        this.render();
    }

    updateTheme(group, name, value) {
        const theme = structuredClone(this.runtime.document.data.settings.theme || {});
        theme[group] = { ...(theme[group] || {}), [name]: value };
        this.runtime.updateDocumentSettings({ theme }, `Change page ${name}`);
    }

    renderHistory() {
        const wrapper = document.createElement('div'); wrapper.className = 'ink-v2-history';
        const history = this.runtime.history;
        const { undo, redo } = history.entries();
        wrapper.appendChild(this.screenTitle('History', 'history', { back: true }));
        const action = document.createElement('div'); action.className = 'ink-v2-history-actions';
        const undoButton = document.createElement('button'); undoButton.type = 'button'; undoButton.textContent = 'Undo'; undoButton.disabled = !undo.length; undoButton.addEventListener('click', () => history.undo());
        const redoButton = document.createElement('button'); redoButton.type = 'button'; redoButton.textContent = 'Redo'; redoButton.disabled = !redo.length; redoButton.addEventListener('click', () => history.redo());
        action.append(undoButton, redoButton); wrapper.appendChild(action);
        if (redo.length) {
            const heading = document.createElement('h3'); heading.textContent = 'Redo'; wrapper.appendChild(heading);
            redo.forEach((label, index) => {
                const item = document.createElement('button'); item.type = 'button'; item.className = 'ink-v2-history-item is-redo';
                item.innerHTML = `<span class="material-symbols-rounded">redo</span><span>${label}</span>`;
                item.addEventListener('click', () => { let n = index + 1; while (n--) history.redo(); });
                wrapper.appendChild(item);
            });
        }
        if (undo.length) {
            const heading = document.createElement('h3'); heading.textContent = 'Undo'; wrapper.appendChild(heading);
            undo.forEach((label, index) => {
                const item = document.createElement('button'); item.type = 'button'; item.className = 'ink-v2-history-item is-undo';
                if (index === 0) item.classList.add('is-current');
                item.innerHTML = `<span class="material-symbols-rounded">${index === 0 ? 'radio_button_checked' : 'undo'}</span><span>${label}</span>`;
                item.addEventListener('click', () => { let n = index + 1; while (n--) history.undo(); });
                wrapper.appendChild(item);
            });
        }
        if (!undo.length && !redo.length) {
            const empty = document.createElement('p'); empty.className = 'ink-v2-history-empty'; empty.textContent = 'No changes yet — every edit becomes an undoable step here.';
            wrapper.appendChild(empty);
        }
        return wrapper;
    }

    renderLibrary() {
        const wrapper = document.createElement('div'); wrapper.className = 'ink-v2-library';
        wrapper.appendChild(this.screenTitle('Elements', 'widgets'));
        const search = document.createElement('input');
        search.type = 'search'; search.className = 'ink-v2-search'; search.placeholder = 'Search elements and sections';
        const groups = document.createElement('div');
        const draw = (query = '') => {
            groups.replaceChildren();
            this.renderComponentLibrary(groups, query);
            this.renderSectionLibrary(groups, query);
            const definitions = this.runtime.elements.list().filter((definition) => !definition.internal && !definition.legacy && !definition.libraryHidden && !isElementHidden(definition.type) && `${definition.title} ${definition.keywords.join(' ')}`.toLowerCase().includes(query.toLowerCase())).sort((a, b) => categoryRank(a.category) - categoryRank(b.category));
            const categorized = Map.groupBy ? Map.groupBy(definitions, (definition) => definition.category) : definitions.reduce((map, definition) => map.set(definition.category, [...(map.get(definition.category) || []), definition]), new Map());
            categorized.forEach((items, category) => {
                const section = document.createElement('details'); section.className = 'ink-v2-library-section'; section.open = true;
                section.innerHTML = `<summary><strong>${category}</strong><span class="material-symbols-rounded">expand_more</span></summary><div class="ink-v2-library-grid"></div>`;
                const grid = section.querySelector('.ink-v2-library-grid');
                items.forEach((definition) => {
                    const item = document.createElement('button'); item.type = 'button'; item.className = 'ink-v2-library-item';
                    item.draggable = true; item.dataset.inkElementType = definition.type;
                    item.innerHTML = `<span class="material-symbols-rounded">${definition.icon}</span><span>${definition.title}</span>`;
                    item.addEventListener('click', () => this.insertDefinition(definition.type));
                    grid.appendChild(item);
                });
                groups.appendChild(section);
            });
            if (!groups.children.length) {
                const empty = document.createElement('div'); empty.className = 'ink-v2-library-empty'; empty.textContent = 'No elements match your search.';
                groups.appendChild(empty);
            }
        };
        search.addEventListener('input', () => draw(search.value));
        draw();
        wrapper.append(search, groups); return wrapper;
    }

    // Named, editable sections — the same archetype vocabulary the Copilot composes with. Placed
    // first because a page is built from sections, then from elements inside them; a click or a
    // drop both go through the runtime's `archetype:insert` event.
    // Component status for the selected layer: a copy shows which component it belongs to and how
    // to share or drop its changes; any other layer can become a component.
    renderComponentBar(node) {
        const bar = document.createElement('div'); bar.className = 'ink-inspector-component';
        const root = this.runtime.componentOf(node.id);
        const button = (label, title, action) => { const item = document.createElement('button'); item.type = 'button'; item.textContent = label; item.title = title; item.addEventListener('click', () => this.runtime.performElementAction(action, node.id)); return item; };
        if (!root) {
            if (['header', 'footer'].includes(node.type)) return bar;
            bar.classList.add('is-plain');
            bar.append(button('Create component', 'Reuse this layer anywhere on the page and update every copy at once', 'create-component'));
            return bar;
        }
        const entry = this.runtime.document.data.settings.components?.[root.settings.componentId];
        const copies = entry ? this.runtime.document.data.children && instancesCount(this.runtime.document, entry.id) : 0;
        const badge = document.createElement('span'); badge.className = 'ink-inspector-component-name';
        badge.textContent = `${entry?.name || 'Component'}${copies > 1 ? ` · ${copies} copies` : ''}`;
        bar.append(badge, this.renderVariantPicker(root),
            button('Update all', 'Apply this copy’s design to the component and every copy (each keeps its own text and images)', 'push-component'),
            button('Reset', 'Drop this copy’s design changes', 'reset-component'),
            button('Detach', 'Turn this copy back into ordinary layers', 'detach-component'));
        return bar;
    }

    // Variants of a component, picked per copy. The copy's root carries the choice in
    // settings.state, so the published page paints it without any script; layers inside style
    // themselves per variant through the State switcher. "+ Variant" names a new one (the first
    // also adds "Default", the design as it is).
    renderVariantPicker(root) {
        const wrap = document.createElement('span'); wrap.className = 'ink-inspector-variants';
        const definition = this.runtime.elements.get(root.type);
        const names = elementStateNames(definition, root.settings);
        const labels = elementStateLabels(definition, root.settings);
        if (names.length) {
            const select = document.createElement('select'); select.setAttribute('aria-label', 'Variant'); select.title = 'Which variant this copy shows';
            names.forEach((name) => select.add(new Option(labels[name] || name, name)));
            select.value = initialState(definition, root.settings) || names[0];
            select.addEventListener('change', () => this.runtime.update(root.id, { settings: { state: select.value } }, 'Change variant'));
            wrap.appendChild(select);
        }
        const add = document.createElement('button'); add.type = 'button'; add.textContent = '+ Variant'; add.title = 'Add a variant to this component';
        add.addEventListener('click', () => {
            const input = document.createElement('input'); input.type = 'text'; input.placeholder = 'Variant name'; input.className = 'ink-inspector-variant-name';
            let done = false;
            const commit = () => {
                if (done) return; done = true;
                const name = normalizeStateName(input.value);
                if (!isValidStateName(name)) { input.replaceWith(add); return; }
                const list = normalizeStateList([...(names.length ? names : ['default']), name]);
                this.runtime.update(root.id, { settings: { stateNames: list, state: names.length ? (root.settings.state || names[0]) : 'default' } }, 'Add variant');
            };
            input.addEventListener('keydown', (event) => { if (event.key === 'Enter') commit(); if (event.key === 'Escape') input.replaceWith(add); });
            input.addEventListener('blur', commit, { once: true });
            add.replaceWith(input); input.focus();
        });
        wrap.appendChild(add);
        return wrap;
    }

    renderComponentLibrary(host, query = '') {
        const search = String(query || '').toLowerCase();
        const entries = listComponents(this.runtime.document.data.settings).filter((entry) => !search || `${entry.name} component`.toLowerCase().includes(search));
        if (!entries.length) return;
        const section = document.createElement('details'); section.className = 'ink-v2-library-section ink-v2-library-components'; section.open = true;
        section.innerHTML = '<summary><strong>Components</strong><span class="material-symbols-rounded">expand_more</span></summary><div class="ink-v2-library-grid"></div>';
        const grid = section.querySelector('.ink-v2-library-grid');
        entries.forEach((entry) => {
            const item = document.createElement('button'); item.type = 'button'; item.className = 'ink-v2-library-item ink-v2-library-item--component';
            item.innerHTML = `<span class="material-symbols-rounded" aria-hidden="true">widgets</span><span></span>`;
            item.lastElementChild.textContent = entry.name; item.title = `Add a copy of ${entry.name}`;
            item.addEventListener('click', () => {
                const selected = this.runtime.selection.selectedId ? this.runtime.document.get(this.runtime.selection.selectedId) : null;
                const parent = selected && this.runtime.document.parentOf(selected.id);
                const siblings = parent ? parent.children : this.runtime.document.data.children;
                const target = selected ? { parentId: parent?.id || null, index: siblings.findIndex((child) => child.id === selected.id) + 1 } : {};
                this.runtime.insertComponent(entry.id, target);
            });
            grid.appendChild(item);
        });
        host.appendChild(section);
    }

    renderSectionLibrary(host, query = '') {
        const search = String(query || '').toLowerCase();
        const entries = listArchetypes().filter((entry) => !search
            || `${entry.label} ${entry.name} ${entry.category} ${entry.description} ${entry.variants.join(' ')}`.toLowerCase().includes(search)
            || 'sections'.includes(search) || 'block'.includes(search));
        if (!entries.length) return;
        const section = document.createElement('details');
        section.className = 'ink-v2-library-section ink-v2-library-sections';
        section.open = true;
        section.innerHTML = `<summary><strong>Sections</strong><span class="material-symbols-rounded">expand_more</span></summary><div class="ink-v2-library-grid"></div>`;
        const grid = section.querySelector('.ink-v2-library-grid');
        entries.forEach((entry) => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'ink-v2-library-item ink-v2-library-item--section';
            item.draggable = true;
            item.dataset.inkArchetype = entry.name;
            item.dataset.inkArchetypeVariant = entry.variants[0];
            item.title = `${entry.label} — ${entry.description}`;
            item.innerHTML = `<span class="material-symbols-rounded">${SECTION_ICONS[entry.category] || 'view_quilt'}</span><span>${entry.label}</span>`;
            item.addEventListener('click', () => this.insertArchetype(entry.name, entry.variants[0]));
            grid.appendChild(item);
        });
        host.appendChild(section);
    }

    insertArchetype(name, variant) {
        if (isArchetypeHidden(name)) return;
        this.runtime.events.emit('archetype:insert', { name, variant, parentId: this.insertionParentId || null });
    }

    insertDefinition(type) {
        if (isElementHidden(type)) return;
        const selected = this.runtime.selection.selectedId && this.runtime.document.get(this.runtime.selection.selectedId);
        let overrides = {};
        if (type === 'columns') {
            overrides = { settings: { structure: '50,50' }, children: [this.runtime.create('column'), this.runtime.create('column')] };
        }
        const candidate = this.runtime.create(type, overrides);
        const preferredParent = this.insertionParentId && this.runtime.document.get(this.insertionParentId);
        let target = preferredParent && this.runtime.elements.accepts(preferredParent, candidate) ? { parentId: preferredParent.id } : null;
        if (!target && selected && this.runtime.elements.accepts(selected, candidate)) target = { parentId: selected.id };
        if (!target && selected) {
            const parent = this.runtime.document.parentOf(selected.id);
            if (parent && this.runtime.elements.accepts(parent, candidate)) {
                const index = parent.children.findIndex((child) => child.id === selected.id) + 1;
                target = { parentId: parent.id, index };
            }
        }
        // Frames are drawn, rather than immediately dropped as anonymous empty boxes. This
        // keeps normal document insertion for every other element while giving authors the
        // deliberate freeform composition workflow they expect from a Frame.
        if (type === 'frame') {
            this.runtime.events.emit('frame:draw', { parentId: target?.parentId || null });
            return;
        }
        const node = this.runtime.insert(type, target || {}, overrides);
        this.runtime.selection.select(node.id);
    }

    renderSettings() {
        const node = this.runtime.document.get(this.runtime.selection.selectedId);
        if (!node) {
            const empty = document.createElement('div');
            empty.className = 'ink-studio-empty';
            empty.innerHTML = '<span class="material-symbols-rounded">touch_app</span><h2>Make it yours</h2><p>Select a layer to adjust its layout, appearance, and behavior. Double-click text to write directly on the canvas.</p><button type="button" data-start="frame">Draw a frame <kbd>F</kbd></button><button type="button" data-start="heading">Add text <kbd>T</kbd></button><button type="button" data-start="elements">Explore elements <kbd>I</kbd></button>';
            empty.querySelectorAll('[data-start]').forEach((button) => button.addEventListener('click', () => {
                if (button.dataset.start === 'elements') this.runtime.events.emit('library:open', {});
                else this.runtime.panel.insertDefinition(button.dataset.start);
            }));
            return empty;
        }
        const definition = this.runtime.elements.get(node.type);
        const selectedCount = this.runtime.selection.selectedIds.size;
        const titleSuffix = selectedCount > 1 ? ` <small style="opacity:.6">(${selectedCount})</small>` : '';
        const wrapper = document.createElement('div');
        wrapper.innerHTML = `<div class="ink-v2-element-title"><button type="button" data-back aria-label="Back to elements"><span class="material-symbols-rounded">arrow_back</span></button><span class="ink-v2-edit-label">Edit</span><strong>${definition.title}${titleSuffix}</strong></div><div class="ink-v2-control-tabs"></div><div class="ink-v2-controls"></div>`;
        wrapper.querySelector('[data-back]').addEventListener('click', () => { this.runtime.selection.clear(); if (window.sidebarTabManager) window.sidebarTabManager.openTab(document.querySelector('[data-tab="widgets"]')); const main = this.runtime.panel; if (main) { main.route = 'elements'; main.render(); } });
        const identity = document.createElement('div'); identity.className = 'ink-inspector-identity';
        const name = document.createElement('input'); name.type = 'text'; name.value = layerName(node, definition); name.setAttribute('aria-label', 'Layer name');
        name.addEventListener('change', () => this.runtime.update(node.id, { settings: { label: name.value.trim() || definition.title } }, 'Rename layer'));
        const path = document.createElement('nav'); path.className = 'ink-inspector-path'; path.setAttribute('aria-label', 'Selection ancestors');
        const ancestors = this.runtime.document.pathTo(node.id).slice(0, -1);
        const labelOf = (ancestor) => layerName(ancestor, this.runtime.elements.get(ancestor.type));
        const crumb = (label, onClick) => {
            const button = document.createElement('button'); button.type = 'button'; button.textContent = label; button.title = label;
            button.addEventListener('click', onClick); return button;
        };
        path.appendChild(crumb('Page', () => this.runtime.selection.clear()));
        // A deep tree rendered a row of equally-truncated crumbs that read as noise. Keep the root and
        // the branch the selection actually lives in, and fold the middle behind an ellipsis the
        // author can open when they want every level.
        const unfolded = this.pathExpandedFor === node.id;
        const folded = !unfolded && ancestors.length > 3;
        if (folded) {
            path.append('›', crumb(labelOf(ancestors[0]), () => this.runtime.selection.select(ancestors[0].id)));
            const hiddenCount = ancestors.length - 3;
            const more = crumb('…', () => { this.pathExpandedFor = node.id; this.render(); });
            more.classList.add('ink-inspector-path-more');
            more.title = `Show ${hiddenCount} hidden level${hiddenCount === 1 ? '' : 's'}`;
            more.setAttribute('aria-label', more.title);
            path.append('›', more);
            ancestors.slice(-2).forEach((ancestor) => path.append('›', crumb(labelOf(ancestor), () => this.runtime.selection.select(ancestor.id))));
        } else {
            ancestors.forEach((ancestor) => path.append('›', crumb(labelOf(ancestor), () => this.runtime.selection.select(ancestor.id))));
        }
        identity.append(name, path, this.renderComponentBar(node)); wrapper.querySelector('.ink-v2-element-title').replaceWith(identity);
        // One state selector for the whole inspector. A "Normal" dropdown repeated under every
        // section read as form noise; the author picks the state once and every state-aware section
        // below follows it.
        const declaredStates = elementStateNames(definition, node.settings).map((name) => stateKey(name));
        // A layer inside a component with variants can be styled for each of them: the switcher
        // also lists the variants of the nearest provider above, and previews them there.
        this.stateOwners = {};
        const provider = stateProvidersAbove(this.runtime.document, this.runtime.elements, node.id)[0];
        const providerLabels = {};
        if (provider) provider.names.forEach((name) => {
            const key = stateKey(name);
            if (declaredStates.includes(key)) return;
            declaredStates.push(key); this.stateOwners[key] = provider.node.id;
            providerLabels[key] = `${provider.labels[name] || name} · variant`;
        });
        const stateAware = [...new Set([
            ...definition.controls.filter((control) => (this.activeTab === 'all' || control.tab === this.activeTab) && control.states).flatMap((control) => Array.isArray(control.states) ? control.states : ['base', 'hover']),
            ...declaredStates,
        ])];
        if (stateAware.length > 1) {
            if (!stateAware.includes(this.activeState)) this.activeState = stateAware[0];
            const bar = document.createElement('div'); bar.className = 'ink-inspector-states';
            const caption = document.createElement('span'); caption.className = 'ink-inspector-states-label'; caption.textContent = 'State';
            const labels = { base: 'Default', hover: 'Hover', focus: 'Focus', active: 'Active', ...providerLabels, ...Object.fromEntries(Object.entries(elementStateLabels(definition, node.settings)).map(([name, label]) => [stateKey(name), label])) };
            const select = document.createElement('select'); select.setAttribute('aria-label', 'Preview state');
            stateAware.forEach((state) => select.add(new Option(labels[state] || state, state)));
            select.value = this.activeState;
            select.addEventListener('change', () => { this.activeState = select.value; this.previewComponentState(node, select.value); this.render(); });
            bar.append(caption, select);
            identity.appendChild(bar);
        }
        if (['div', 'section', 'column'].includes(node.type) && !definition.controls.some((control) => control.type === 'layout-flow')) {
            const layout = document.createElement('section'); layout.className = 'ink-inspector-layout'; layout.innerHTML = '<strong>Layout</strong><div role="group" aria-label="Layout mode"></div>';
            const device = this.runtime.responsive.device;
            const base = { ...node.styles.desktop?.base, ...(device === 'tablet' || device === 'mobile' ? node.styles.tablet?.base : {}), ...(device === 'mobile' ? node.styles.mobile?.base : {}) };
            const active = base.display === 'flex' ? (base['flex-direction'] === 'row' ? 'Row' : 'Stack') : base.display === 'grid' ? 'Grid' : 'Flow';
            [['Flow', { display: 'block' }], ['Row', { display: 'flex', 'flex-direction': 'row' }], ['Stack', { display: 'flex', 'flex-direction': 'column' }], ['Grid', { display: 'grid', 'grid-template-columns': 'repeat(2, minmax(0, 1fr))' }]].forEach(([label, patch]) => {
                const button = document.createElement('button'); button.type = 'button'; button.textContent = label; button.setAttribute('aria-pressed', String(active === label));
                button.addEventListener('click', () => this.runtime.update(node.id, { styles: { [device]: { base: patch } } }, `Set ${label.toLowerCase()} layout`)); layout.querySelector('div').appendChild(button);
            });
            identity.after(layout);
        }
        const tabs = wrapper.querySelector('.ink-v2-control-tabs');
        const availableTabs = ['all', ...['content', 'style', 'advanced'].filter((tab) => definition.controls.some((control) => control.tab === tab))];
        if (!availableTabs.includes(this.activeTab)) this.activeTab = availableTabs[0] || 'content';
        availableTabs.forEach((tab) => {
            const labels = { all: 'Design', content: 'Content', style: 'Style', advanced: 'Advanced', ...(definition.tabLabels || {}) };
            const icons = { all: 'sliders-horizontal', content: 'edit', style: 'contrast', advanced: 'settings', ...(definition.tabIcons || {}) };
            const button = document.createElement('button'); button.type = 'button'; button.className = tab === this.activeTab ? 'is-active' : '';
            button.innerHTML = `<span class="material-symbols-rounded" aria-hidden="true">${icons[tab]}</span><span>${labels[tab]}</span>`;
            button.addEventListener('click', () => { this.activeTab = tab; this.render(); }); tabs.appendChild(button);
        });
        const filter = document.createElement('details'); filter.className = 'ink-inspector-filter';
        const filterLabel = document.createElement('summary'); filterLabel.textContent = this.activeTab === 'all' ? 'Showing all properties' : `Showing ${this.activeTab} properties`;
        tabs.replaceWith(filter); filter.append(filterLabel, tabs);
        // Panel search: filter the settings that are on screen instead of making an author hunt
        // through sections. It filters the visible tab; the hint names the tab that matches when
        // this one does not.
        const search = document.createElement('div'); search.className = 'ink-v2-control-search';
        const searchIcon = document.createElement('span'); searchIcon.className = 'material-symbols-rounded'; searchIcon.setAttribute('aria-hidden', 'true'); searchIcon.textContent = 'search';
        const searchInput = document.createElement('input'); searchInput.type = 'search'; searchInput.value = this.controlFilter;
        searchInput.placeholder = 'Search properties'; searchInput.setAttribute('aria-label', 'Search properties');
        const searchCount = document.createElement('span'); searchCount.className = 'ink-v2-control-search-count';
        search.append(searchIcon, searchInput, searchCount);
        const empty = document.createElement('p'); empty.className = 'ink-v2-control-search-empty'; empty.hidden = true;
        filter.after(search);
        const rows = [];
        const groupNodes = [];
        const matchText = (candidate) => `${candidate.label || ''} ${candidate.name || ''} ${candidate.section || ''} ${candidate.type || ''}`.toLowerCase();
        const applyFilter = () => {
            const query = searchInput.value.trim().toLowerCase();
            this.controlFilter = query;
            let shown = 0;
            rows.forEach((entry) => {
                const match = !query || entry.text.includes(query);
                entry.row.hidden = !match;
                if (match) shown += 1;
            });
            sections.forEach((section) => {
                const anyVisible = [...section.querySelectorAll('.ink-v2-control')].some((row) => !row.hidden);
                section.hidden = !anyVisible;
                if (query && anyVisible) section.open = true;
            });
            groupNodes.forEach((group) => {
                const anyVisible = [...group.querySelectorAll('.ink-v2-control')].some((row) => !row.hidden);
                group.hidden = !anyVisible;
                if (query && anyVisible) group.open = true;
            });
            searchCount.textContent = query ? `${shown} of ${rows.length}` : '';
            const elsewhere = query && !shown
                ? ['content', 'style', 'advanced'].filter((tab) => tab !== this.activeTab && definition.controls.some((candidate) => candidate.tab === tab && matchText(candidate).includes(query)))
                : [];
            empty.hidden = !(query && !shown);
            empty.textContent = elsewhere.length
                ? `No settings match "${query}" in this tab. Try the ${elsewhere.map((tab) => tab[0].toUpperCase() + tab.slice(1)).join(' or ')} tab.`
                : `No settings match "${query}".`;
        };
        searchInput.addEventListener('input', applyFilter);
        searchInput.addEventListener('keydown', (event) => { if (event.key === 'Escape') { searchInput.value = ''; applyFilter(); } });
        const controlsHost = wrapper.querySelector('.ink-v2-controls');
        const sections = new Map();
        const groups = new Map();
        let tabControls = definition.controls.filter((control) => (this.activeTab === 'all' || control.tab === this.activeTab) && this.controlIsActive(control, node));
        if (['all', 'style'].includes(this.activeTab) && node.type !== 'shader' && !tabControls.some((control) => control.type === 'background')) {
            tabControls = tabControls.filter((control) => !['background-color', 'background-image'].includes(control.name));
            tabControls.push({ name: 'background', type: 'background', target: 'styles', tab: 'style', section: 'Fill', label: 'Fill' });
        }
        // Named style metadata resolves to the explicit part. Rendering the inherited
        // advanced version too produces two editors for the very same property.
        tabControls = tabControls.filter((control) => control.part || !definition.controls.some((other) => other.part && other.name === control.name && other.target === control.target));
        if (this.activeTab === 'all') {
            const combinedLayout = tabControls.some((control) => control.type === 'alignment-gap');
            tabControls = tabControls.filter((control) => !(combinedLayout && ['padding', 'overflow'].includes(control.name)));
            tabControls = tabControls.map((control) => {
                let section = control.section;
                if (['Container', 'Frame'].includes(section)) section = 'Layout';
                // Binding a field to live data is a deliberate, occasional step; it waits in its own
                // closed group instead of sitting under every heading's text.
                if (control.type === 'data-binding') section = 'Data';
                if (control.target === 'styles') {
                    if (['min-width', 'max-width', 'min-height', 'max-height', 'aspect-ratio'].includes(control.name)) section = 'Constraints';
                    if (['opacity', 'border-radius'].includes(control.name)) section = 'Appearance';
                    if (control.name === 'rotate') section = 'Positioning';
                    if (['background', 'background-color', 'background-image'].includes(control.name)) section = 'Fill';
                }
                if (control.type === 'resizing' || (control.target === 'styles' && ['width', 'height'].includes(control.name))) section = 'Layout';
                if (control.type === 'css-filters' || ['box-shadow', 'text-shadow', 'backdrop-filter'].includes(control.name)) section = 'Effects';
                if (control.type === 'border') section = 'Stroke';
                if (node.type === 'image') {
                    if (['image-width', 'image-height'].includes(control.name)) section = 'Image sizing';
                    if (['image-max-width', 'image-max-height', 'image-aspect-ratio'].includes(control.name)) section = 'Constraints';
                    if (['caption', 'caption-color'].includes(control.name)) section = 'Caption';
                    if (control.name === 'link') section = 'Link';
                }
                return { ...control, section };
            });
            const order = ['Positioning', 'Layout', 'Grid', 'Image', 'Shader', 'Content', 'Text', 'Heading', 'Typography', 'Appearance', 'Fill', 'Background', 'Stroke', 'Border', 'Effects'];
            tabControls.sort((a, b) => { const rank = (section) => order.includes(section) ? order.indexOf(section) : 99; return rank(a.section) - rank(b.section); });
        }
        tabControls.forEach((control) => {
            // A section belongs to the group its *tab* implies. "Link" is content where it holds a
            // destination and style where it holds a colour, so the two never collapse into whichever
            // control happened to come first.
            const sectionKey = `${control.tab}:${control.section}`;
            if (!sections.has(sectionKey)) {
                const groupKey = groupForSection(control.section, control.tab);
                if (!groups.has(groupKey)) {
                    const group = document.createElement('details');
                    // "section group" rather than "control group": the control rows already own
                    // .ink-v2-control-group for grouped inputs inside a single control.
                    group.className = 'ink-v2-section-group';
                    group.dataset.group = groupKey;
                    const groupLabel = SECTION_GROUPS.find((entry) => entry.key === groupKey)?.label || 'Properties';
                    group.innerHTML = `<summary><span>${groupLabel}</span><span class="ink-v2-section-chevron" aria-hidden="true">⌄</span></summary><div class="ink-v2-section-list"></div>`;
                    const store = `${node.type}:${this.activeTab}:${groupKey}`;
                    group.open = this.openGroups.has(store) ? this.openGroups.get(store) : (OPEN_GROUPS[this.activeTab] || OPEN_GROUPS.all).includes(groupKey);
                    group.addEventListener('toggle', () => { if (group.isConnected) this.openGroups.set(store, group.open); });
                    groups.set(groupKey, group); groupNodes.push(group); controlsHost.appendChild(group);
                }
                const groupLabel = SECTION_GROUPS.find((entry) => entry.key === groupKey)?.label || '';
                const section = document.createElement('details');
                section.className = 'ink-v2-control-section';
                section.dataset.tab = control.tab;
                section.dataset.section = String(control.section || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
                section.innerHTML = `<summary><span>${control.section === 'Positioning' ? 'Position' : control.section}</span><span class="ink-v2-section-chevron" aria-hidden="true">⌄</span></summary>`;
                // When a section is named after its own group the header repeats the group label
                // ("Content" under CONTENT). The section stays in the DOM as the grouping anchor, but
                // its controls read as a direct continuation of the group instead of a second title.
                const redundant = String(control.section || '').toLowerCase() === groupLabel.toLowerCase();
                if (redundant) section.dataset.redundant = '1';
                // The group carries the collapse decision, so a section opens with it and only
                // remembers its own toggle once the author closes it deliberately.
                const key = `${node.type}:${this.activeTab}:${sectionKey}`;
                section.open = redundant ? true : (this.openSections.has(key) ? this.openSections.get(key) : true);
                section.addEventListener('toggle', () => { if (section.isConnected) this.openSections.set(key, section.open); });
                sections.set(sectionKey, section);
                groups.get(groupKey).querySelector('.ink-v2-section-list').appendChild(section);
            }
            const section = sections.get(sectionKey);
            // State-capable controls follow the inspector's one state selector, as long as the
            // element actually declares the state being previewed.
            const stateList = Array.isArray(control.states) ? control.states : ['base', 'hover'];
            const state = control.states ? ([...stateList, ...declaredStates].includes(this.activeState) ? this.activeState : 'base') : control.state;
            const controlRow = this.renderControl(state ? { ...control, state } : control, node);
            rows.push({ row: controlRow, text: matchText(control) });
            section.appendChild(controlRow);
        });
        // Groups read in a fixed order — layout before appearance before motion — whichever section
        // an element definition happens to declare first.
        // Text layers are edited for their type first: Typography follows Content, ahead of Layout.
        const textLayer = ['heading', 'paragraph', 'text', 'rich-text', 'button', 'link', 'text-editor'].includes(node.type);
        const groupOrder = textLayer ? ['content', 'typography', ...SECTION_GROUP_ORDER.filter((key) => !['content', 'typography'].includes(key))] : SECTION_GROUP_ORDER;
        groupNodes.sort((a, b) => groupOrder.indexOf(a.dataset.group) - groupOrder.indexOf(b.dataset.group)).forEach((group) => controlsHost.appendChild(group));
        controlsHost.appendChild(empty);
        applyFilter();
        return wrapper;
    }

    controlIsActive(control, node) {
        if (!control.condition) return true;
        const test = (conditions) => Object.entries(conditions).every(([name, expected]) => {
            const device = this.runtime.responsive.device;
            const styles = { ...node.styles.base, ...node.styles.desktop?.base, ...(device !== 'desktop' ? node.styles.tablet?.base : {}), ...(device === 'mobile' ? node.styles.mobile?.base : {}) };
            // `children` is a structural predicate, not a style value: controls can show or hide
            // based on whether the element holds child elements (e.g. Tabs switches from its text
            // repeater to panel children).
            const actual = name === 'children' ? node.children : (styles[name] ?? node.settings[name]);
            if (Array.isArray(expected)) return expected.includes(actual);
            if (expected === '__not_empty__') return name === 'children' ? !!(actual || []).length : (actual !== undefined && actual !== null && actual !== '');
            if (name === 'children') return (actual || []).length === Number(expected);
            return actual === expected;
        });
        const condition = control.condition;
        if (condition.any) return condition.any.some(test);
        if (condition.all) return condition.all.every(test);
        if (condition.not) return !test(condition.not);
        return test(condition);
    }

    // Preview a component state on the canvas while the author styles it. The attribute is
    // rewritten on every canvas render from the store, so this never touches saved data.
    previewComponentState(node, state) {
        if (!node || !this.runtime?.events) return;
        // Clear any variant previewed on a provider above, then preview on whoever owns the state.
        Object.values(this.stateOwners || {}).forEach((id) => this.runtime.events.emit('element:preview-state', { id, state: null }));
        const owner = state && this.stateOwners?.[state];
        if (owner) { this.runtime.events.emit('element:preview-state', { id: node.id, state: null }); this.runtime.events.emit('element:preview-state', { id: owner, state }); return; }
        this.runtime.events.emit('element:preview-state', { id: node.id, state: state && state.startsWith('state:') ? state : null });
    }

    // The value a style control's layer actually renders with when it stores none of its own:
    // inherited, from the theme, or from the element's defaults. Shown as a hint, never written.
    computedValue(control, node) {
        if (control.target !== 'styles') return '';
        const element = this.runtime.canvas?.instances?.get(node.id)?.element;
        if (!element?.ownerDocument?.defaultView) return '';
        const definition = this.runtime.elements.get(node.type);
        const selector = control.part && control.part !== 'root' ? definition.selectors?.[control.part] : null;
        let target = element;
        if (selector && selector !== '&') { try { target = element.matches(selector) ? element : element.querySelector(selector); } catch (_) { target = null; } }
        if (!target) return '';
        const property = control.property || control.name;
        if (property.startsWith('__') || !/^[a-z-]+$/.test(property)) return '';
        return element.ownerDocument.defaultView.getComputedStyle(target).getPropertyValue(property).trim();
    }

    currentValue(control, node) {
        if (control.target === 'settings' || (control.target !== 'styles' && control.tab === 'content')) return node.settings[control.name] ?? '';
        const device = this.runtime.responsive.device;
        const location = resolveLocation(control, device);
        const explicit = node.styles[location.device]?.[location.state]?.[control.name];
        if (explicit !== undefined && explicit !== null && explicit !== '') return explicit;
        // Responsive values cascade exactly like the generated CSS. Showing the inherited
        // value prevents a tablet/mobile control from looking unset while the canvas visibly
        // uses its wider-breakpoint value. Resetting still stores an empty override.
        if (control.responsive && location.device !== 'desktop') {
            const widerDevices = location.device === 'mobile' ? ['tablet', 'desktop'] : ['desktop'];
            for (const wider of widerDevices) {
                const inherited = node.styles[wider]?.[location.state]?.[control.name];
                if (inherited !== undefined && inherited !== null && inherited !== '') return inherited;
            }
        }
        return '';
    }

    setValue(control, node, value) {
        const live = this.runtime.document.get(node.id);
        if (!live) return;
        // Batch edit: when multiple elements are selected, apply to all that share
        // the same element type (so button-specific controls don't accidentally apply
        // to a heading).
        const ids = [...this.runtime.selection.selectedIds];
        const targets = ids.length > 1
            ? ids.map((id) => this.runtime.document.get(id)).filter((n) => n && n.type === node.type)
            : [node];
        targets.forEach((target) => {
            if (control.target === 'settings' || (control.target !== 'styles' && control.tab === 'content')) {
                this.runtime.update(target.id, { settings: { [control.name]: value } }, `Change ${control.label}`);
            } else {
                const device = this.runtime.responsive.device;
                const location = resolveLocation(control, device);
                this.runtime.update(target.id, { styles: { [location.device]: { [location.state]: { [control.name]: value } } } }, `Change ${control.label}`);
            }
        });
    }

    // Do the selected layers agree on this control's value? A disagreement is shown as "Mixed"
    // instead of pretending one layer's value is shared by all of them.
    mixedValueFor(control, node) {
        const ids = [...this.runtime.selection.selectedIds];
        if (ids.length < 2) return false;
        const targets = ids.map((id) => this.runtime.document.get(id)).filter((candidate) => candidate && candidate.type === node.type);
        if (targets.length < 2) return false;
        const first = JSON.stringify(this.currentValue(control, targets[0]) ?? null);
        return targets.some((target) => JSON.stringify(this.currentValue(control, target) ?? null) !== first);
    }

    // Reset every control in a section in one undo step.
    resetSection(control, node) {
        const definition = this.runtime.elements.get(node.type);
        const siblings = definition.controls.filter((candidate) => candidate.section === control.section && (this.activeTab === 'all' || candidate.tab === this.activeTab));
        this.runtime.history.begin(`Reset ${control.section || 'settings'}`);
        siblings.forEach((candidate) => this.setValue(candidate, node, candidate.default ?? ''));
        this.runtime.history.commit();
        this.render();
    }

    // Per-control menu: copy a value onto another layer, reset one control, or reset its section.
    // Right-click opens it; a small trigger appears when the row is hovered or focused, so the
    // menu is discoverable without a mouse.
    attachControlMenu(row, control, node) {
        const trigger = document.createElement('button'); trigger.type = 'button'; trigger.className = 'ink-v2-control-menu-trigger';
        trigger.setAttribute('aria-haspopup', 'menu'); trigger.setAttribute('aria-expanded', 'false');
        trigger.setAttribute('aria-label', `${control.label || control.name} options`);
        trigger.title = trigger.getAttribute('aria-label');
        trigger.innerHTML = '<span class="material-symbols-rounded" aria-hidden="true">more_vert</span>';
        const menu = document.createElement('div'); menu.className = 'ink-v2-control-menu'; menu.hidden = true; menu.setAttribute('role', 'menu');
        const close = () => { menu.hidden = true; trigger.setAttribute('aria-expanded', 'false'); };
        const open = () => {
            menu.replaceChildren();
            const entry = (label, run, { disabled = false } = {}) => {
                const button = document.createElement('button'); button.type = 'button'; button.setAttribute('role', 'menuitem'); button.textContent = label; button.disabled = disabled;
                button.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); close(); run(); });
                menu.appendChild(button);
            };
            const copied = this.controlClipboard && this.controlClipboard.name === control.name ? this.controlClipboard : null;
            entry('Copy value', () => { this.controlClipboard = { name: control.name, value: structuredClone(this.currentValue(control, node)) }; });
            entry('Paste value', () => this.setValue(control, node, structuredClone(copied.value)), { disabled: !copied });
            entry('Reset to default', () => { this.setValue(control, node, control.default ?? ''); this.render(); });
            entry(`Reset ${control.section || 'section'}`, () => this.resetSection(control, node));
            menu.hidden = false; trigger.setAttribute('aria-expanded', 'true');
            const dismiss = (event) => {
                if (menu.contains(event.target) || trigger.contains(event.target)) return;
                document.removeEventListener('pointerdown', dismiss, true); close();
            };
            setTimeout(() => document.addEventListener('pointerdown', dismiss, true), 0);
        };
        trigger.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); if (menu.hidden) open(); else close(); });
        trigger.addEventListener('keydown', (event) => { if (event.key === 'Escape') { close(); trigger.focus(); } });
        row.addEventListener('contextmenu', (event) => { event.preventDefault(); event.stopPropagation(); open(); });
        row.append(trigger, menu);
    }

    // A continuous gesture previews live, keeps its DOM/focus, and becomes one undo step.
    scrubValue(control, node, value, finish = false) {
        if (!this.scrubbing) {
            this.scrubbing = true;
            this.ownsScrubTransaction = !this.runtime.history.transaction;
            if (this.ownsScrubTransaction) this.runtime.history.begin(`Change ${control.label}`);
        }
        this.setValue(control, node, value);
        if (finish) {
            this.scrubbing = false;
            if (this.ownsScrubTransaction) this.runtime.history.commit();
            this.ownsScrubTransaction = false;
            this.render();
        }
    }

    mediaValue(control, value, url) {
        return value && typeof value === 'object' && !Array.isArray(value) ? { ...value, url } : url;
    }

    renderResponsiveSwitcher(control, node) {
        const device = this.runtime.responsive.device;
        const icons = { desktop: 'desktop_windows', tablet: 'tablet', mobile: 'smartphone' };
        const holder = document.createElement('div'); holder.className = 'ink-v2-responsive-switcher';
        // The switcher repeats on every responsive row, so it stays quiet until it has something to
        // say: a value this breakpoint actually stores. An inherited value is not an override.
        const state = control.state || this.activeState || 'base';
        const stored = control.target === 'settings' ? undefined : node.styles?.[device]?.[state]?.[control.name];
        const overridden = device !== 'desktop' && stored !== undefined && stored !== null && stored !== '';
        holder.classList.toggle('is-overridden', overridden);
        const trigger = document.createElement('button'); trigger.type = 'button'; trigger.className = 'ink-v2-responsive-trigger';
        trigger.title = overridden ? `Overridden on ${device}` : `Responsive — editing ${device}`;
        trigger.setAttribute('aria-label', trigger.title); trigger.innerHTML = `<span class="material-symbols-rounded">${icons[device]}</span>`;
        const popover = document.createElement('div'); popover.className = 'ink-v2-responsive-menu'; popover.setAttribute('role', 'menu');
        ['desktop', 'tablet', 'mobile'].forEach((name) => {
            const button = document.createElement('button'); button.type = 'button'; button.className = name === device ? 'is-active' : ''; button.setAttribute('role', 'menuitem');
            button.innerHTML = `<span class="material-symbols-rounded">${icons[name]}</span><span>${name[0].toUpperCase() + name.slice(1)}</span>`;
            button.addEventListener('click', () => { this.setDevice(name); holder.classList.remove('is-open'); this.render(); });
            popover.appendChild(button);
        });
        trigger.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); holder.classList.toggle('is-open'); });
        document.addEventListener('click', (event) => { if (!holder.contains(event.target)) holder.classList.remove('is-open'); }, { signal: this.renderAbort.signal });
        holder.append(trigger, popover);
        return holder;
    }

    setDevice(device) {
        const button = document.querySelector(`.ink-appbar-center [id="${device}ModeButton"]`);
        if (button) { button.click(); return; }
        const builder = window.builder;
        if (builder && typeof builder.setDevice === 'function') builder.setDevice(device);
        else this.runtime.responsive.setDevice(device);
    }

    // Ink section/columns structure presets: set widths and reconcile child columns.
    applyStructure(node, structure) {
        const runtime = this.runtime;
        const count = String(structure).split(',').length;
        runtime.history.begin(`Set ${count}-column structure`);
        if (node.type === 'section') {
            (node.children || []).filter((child) => child.type === 'columns').forEach((child) => runtime.remove(child.id));
            const columns = runtime.create('columns', { settings: { structure } });
            runtime.history.execute({ label: 'Add columns', do: () => runtime.document.insert(columns, { parentId: node.id }), undo: () => runtime.document.remove(columns.id) });
            for (let i = 0; i < count; i += 1) {
                const column = runtime.create('column');
                runtime.history.execute({ label: 'Add column', do: () => runtime.document.insert(column, { parentId: columns.id }), undo: () => runtime.document.remove(column.id) });
            }
            runtime.history.commit();
        } else {
            const existing = node.children || [];
            for (let i = existing.length; i < count; i += 1) {
                const column = runtime.create('column');
                runtime.history.execute({ label: 'Add column', do: () => runtime.document.insert(column, { parentId: node.id }), undo: () => runtime.document.remove(column.id) });
            }
            existing.slice(count).forEach((child) => runtime.remove(child.id));
            runtime.update(node.id, { settings: { structure } }, 'Set structure');
            runtime.history.commit();
        }
    }

    renderControl(control, node) {
        const row = document.createElement('div'); row.className = 'ink-v2-control';
        // Stable identifier so render() can restore focus to the same control after a live edit.
        row.dataset.controlType = control.type;
        row.dataset.inkControl = String(control.name || control.label || '').replace(/[^a-z0-9-]+/gi, '-');
        // The layer's own words are the field an author edits most, so it carries a little more
        // presence than the settings arranged around it.
        if (control.tab === 'content' && ['text', 'textarea', 'wysiwyg'].includes(control.type)) row.classList.add('ink-v2-primary-field');
        // Thread the active Normal/Hover/Focus state into state-capable controls.
        if (control.states && !control.state) control = { ...control, state: this.activeState || 'base' };
        if (control.type !== 'background' && !control.hideLabel) {
            const label = document.createElement('label'); label.textContent = control.label;
            if (control.responsive) {
                const switcher = this.renderResponsiveSwitcher(control, node);
                label.appendChild(switcher);
            }
            row.appendChild(label);
        }
        if (control.description && control.type !== 'background') {
            const hint = document.createElement('p'); hint.className = 'ink-v2-control-description'; hint.textContent = control.description;
            row.appendChild(hint);
        }
        // A control shared by several selected layers reads "Mixed" until the author writes a value,
        // which is then applied to every layer of that type (see setValue's batch edit).
        const mixed = this.mixedValueFor(control, node);
        if (mixed) row.dataset.mixed = '1';
        const value = mixed ? '' : this.currentValue(control, node);
        if (mixed && !control.hideLabel) {
            const badge = document.createElement('span'); badge.className = 'ink-v2-mixed-badge'; badge.textContent = 'Mixed';
            badge.title = `Editing ${this.runtime.selection.selectedIds.size} layers`;
            row.appendChild(badge);
        }
        this.attachControlMenu(row, control, node);
        // Composably delegated to the control registry (see EditorRuntime registrations).
        const renderer = this.runtime.controls.has(control.type) ? this.runtime.controls.get(control.type) : null;
        if (renderer) return renderer(this, control, node, value, row);
        let input;
        if (control.type === 'textarea' || control.type === 'code') { input = document.createElement('textarea'); input.value = value; input.classList.toggle('ink-v2-code', control.type === 'code'); }
        else if (['select', 'select2', 'font', 'animation', 'exit-animation', 'hover-animation'].includes(control.type)) {
            input = document.createElement('select');
            (control.options || []).forEach((option) => { const item = document.createElement('option'); item.value = valueFor(option); item.textContent = labelFor(option); input.appendChild(item); }); input.value = value !== '' && value !== undefined && value !== null ? value : (control.default ?? '');
        } else if (control.type === 'choose' || control.type === 'visual-choice') {
            input = document.createElement('div'); input.className = 'ink-v2-choose'; input.setAttribute('role', 'radiogroup'); input.setAttribute('aria-label', control.label || 'Choose an option');
            (control.options || []).forEach((option) => {
                const button = document.createElement('button'); button.type = 'button';
                const icon = typeof option === 'object' ? option.icon : null;
                button.innerHTML = icon ? `<span class="material-symbols-rounded" aria-hidden="true">${icon}</span>` : labelFor(option);
                if (!icon) button.textContent = labelFor(option);
                button.className = value === valueFor(option) ? 'is-active' : '';
                button.setAttribute('aria-label', labelFor(option) || String(valueFor(option)));
                button.setAttribute('role', 'radio'); button.setAttribute('aria-checked', value === valueFor(option) ? 'true' : 'false');
                button.addEventListener('click', () => this.setValue(control, node, valueFor(option)));
                input.appendChild(button);
            });
            row.appendChild(input); return row;
        } else if (control.type === 'size') {
            input = document.createElement('div'); input.className = 'ink-v2-size';
            const number = document.createElement('input'); number.type = 'number'; number.value = value && typeof value === 'object' ? value.size ?? '' : '';
            const unit = document.createElement('select'); unit.className = 'ink-v2-unit';
            (control.units || ['px']).forEach((name) => { const option = document.createElement('option'); option.value = name; option.textContent = name; unit.appendChild(option); });
            unit.value = value?.unit || control.units?.[0] || 'px'; input.append(number, unit);
            const commit = () => this.setValue(control, node, number.value === '' ? '' : { size: Number(number.value), unit: unit.value });
            number.addEventListener('change', commit);
            number.addEventListener('keydown', (event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                commit();
                number.blur();
            });
            unit.addEventListener('change', commit);
            row.appendChild(input); return row;
        } else {
            input = document.createElement('input');
            input.type = control.type === 'color' ? 'color' : control.type === 'number' ? 'number' : control.type === 'url' ? 'url' : control.type === 'date-time' ? 'datetime-local' : 'text';
            input.value = value !== '' && value !== undefined && value !== null ? value : (control.default ?? '');
            if (input.value === '' && control.type !== 'color') { const shown = this.computedValue(control, node); if (shown && shown !== 'normal' && shown !== 'auto') input.placeholder = shown; }
        }
        const commit = () => {
            let next = input.value;
            this.setValue(control, node, next);
        };
        input.addEventListener('change', commit);
        input.addEventListener('blur', commit);
        input.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' || input.tagName === 'TEXTAREA') return;
            event.preventDefault();
            commit();
            input.blur();
        });
        row.appendChild(input);
        if (control.responsive && this.runtime.responsive.device !== 'desktop') {
            const reset = document.createElement('button'); reset.type = 'button'; reset.className = 'ink-v2-inherit'; reset.title = 'Inherit from wider device'; reset.innerHTML = '<span class="material-symbols-rounded">restart_alt</span>'; reset.addEventListener('click', () => this.setValue(control, node, '')); row.appendChild(reset);
        }
        return row;
    }

    renderNavigator() {
        const wrapper = document.createElement('div'); wrapper.className = 'ink-v2-navigator';
        const list = document.createElement('ul');
        const renderNode = (node) => {
            const item = document.createElement('li');
            item.dataset.inkNavigatorItem = node.id;
            const row = document.createElement('div'); row.className = 'ink-v2-navigator-row';
            row.setAttribute('role', 'treeitem');
            if (node.children?.length) row.setAttribute('aria-expanded', this.expandedNodes.has(node.id) ? 'true' : 'false');
            const definition = this.runtime.elements.get(node.type);
            const toggle = document.createElement('button'); toggle.type = 'button'; toggle.className = 'ink-v2-navigator-toggle'; toggle.textContent = node.children?.length ? (this.expandedNodes.has(node.id) ? '⌄' : '›') : ''; toggle.disabled = !node.children?.length;
            toggle.setAttribute('aria-label', node.children?.length ? 'Toggle children' : '');
            toggle.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); this.toggleNavigatorCollapse(node.id); }); row.appendChild(toggle);
            const button = document.createElement('button'); button.type = 'button'; button.dataset.inkNavigatorId = node.id; button.draggable = true; button.tabIndex = 0;
            const elementIcon = renderIcon(document, `lucide:${lucideName(definition.icon)}`, 'ink-v2-navigator-icon');
            const elementLabel = document.createElement('span'); elementLabel.dataset.inkNavigatorLabel = ''; elementLabel.textContent = layerName(node, definition); elementLabel.title = elementLabel.textContent; button.title = elementLabel.textContent;
            button.append(elementIcon, elementLabel);
            if (node.settings.componentId) button.classList.add('is-component');
            if (node.id === this.runtime.selection.selectedId) button.classList.add('is-active');
            if (node.settings.hidden) button.classList.add('is-hidden');
            if (node.settings.locked) button.classList.add('is-locked');
            button.addEventListener('click', (event) => { this.runtime.selection.select(node.id, { additive: event.shiftKey || event.metaKey || event.ctrlKey }); this.route = 'navigator'; this.render(); this.scrollCanvasTo(node.id); });
            button.addEventListener('pointerenter', () => this.runtime.selection.hover(node.id));
            button.addEventListener('pointerleave', () => this.runtime.selection.hover(null));
            button.addEventListener('dblclick', (event) => { event.preventDefault(); event.stopPropagation(); this.renameNavigatorNode(node, button); });
            button.addEventListener('dragstart', () => { this.navigatorDragId = node.id; });
            row.appendChild(button);
            const tools = document.createElement('span'); tools.className = 'ink-v2-navigator-tools';
            const visibility = document.createElement('button'); visibility.type = 'button'; visibility.className = 'ink-v2-navigator-vis'; visibility.title = node.settings.hidden ? 'Show element' : 'Hide element'; visibility.setAttribute('aria-label', visibility.title); visibility.appendChild(renderIcon(document, `lucide:${node.settings.hidden ? 'eye-off' : 'eye'}`, 'ink-v2-navigator-icon'));
            visibility.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); this.runtime.update(node.id, { settings: { hidden: !node.settings.hidden } }, node.settings.hidden ? 'Show element' : 'Hide element'); });
            tools.appendChild(visibility);
            const lock = document.createElement('button'); lock.type = 'button'; lock.className = 'ink-v2-navigator-lock'; lock.title = node.settings.locked ? 'Unlock element' : 'Lock element'; lock.setAttribute('aria-label', lock.title); lock.appendChild(renderIcon(document, `lucide:${node.settings.locked ? 'lock' : 'unlock'}`, 'ink-v2-navigator-icon'));
            lock.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); this.runtime.update(node.id, { settings: { locked: !node.settings.locked } }, node.settings.locked ? 'Unlock element' : 'Lock element'); });
            tools.appendChild(lock);
            row.appendChild(tools);
            row.addEventListener('dragover', (event) => this.navigatorDragOver(event, row, node));
            row.addEventListener('dragleave', () => { row.classList.remove('is-drop-target'); delete row.dataset.inkNavDrop; });
            row.addEventListener('drop', (event) => this.navigatorDrop(event, row, node));
            row.addEventListener('contextmenu', (event) => {
                event.preventDefault(); event.stopPropagation();
                // Preserve an existing multi-selection when opening its context menu so the
                // user can group those layers just like in a design tool.
                if (!this.runtime.selection.selectedIds.has(node.id)) this.runtime.selection.select(node.id);
                this.openNavigatorMenu(event, node, button);
            });
            item.appendChild(row);
            if (node.children?.length && this.expandedNodes.has(node.id)) { const children = document.createElement('ul'); node.children.forEach((child) => children.appendChild(renderNode(child))); item.appendChild(children); }
            return item;
        };
        this.runtime.document.data.children.forEach((node) => list.appendChild(renderNode(node)));
        wrapper.appendChild(list);
        wrapper.setAttribute('role', 'tree');
        wrapper.addEventListener('keydown', (event) => this.navigatorKeydown(event, wrapper));
        return wrapper;
    }

    toggleNavigatorCollapse(id) {
        this.expandedNodes.has(id) ? this.expandedNodes.delete(id) : this.expandedNodes.add(id);
        this.persistNavigatorExpansion();
        this.render();
    }

    revealNavigatorSelection() {
        const selectedId = this.runtime.selection.selectedId;
        if (!selectedId) return;
        const path = this.runtime.document.pathTo(selectedId) || [];
        path.slice(0, -1).forEach((ancestor) => this.expandedNodes.add(ancestor.id));
        this.persistNavigatorExpansion();
    }

    persistNavigatorExpansion() {
        try { localStorage.setItem('inkwell_builder_nav_expanded', JSON.stringify([...this.expandedNodes])); } catch (_) {}
        this.runtime.events.emit('navigator:expansion', { source: this, ids: [...this.expandedNodes] });
    }

    scrollCanvasTo(id) {
        const canvasEl = this.runtime.canvas.instances.get(id)?.element;
        if (canvasEl) canvasEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

    renameNavigatorNode(node, button) {
        const label = button.querySelector('[data-ink-navigator-label]');
        const definition = this.runtime.elements.get(node.type);
        const input = document.createElement('input'); input.type = 'text'; input.value = layerName(node, definition); label.replaceWith(input); input.focus(); input.select();
        const commit = () => this.runtime.update(node.id, { settings: { label: input.value.trim() } }, 'Rename element');
        input.addEventListener('blur', commit, { once: true });
        input.addEventListener('keydown', (key) => { if (key.key === 'Enter') input.blur(); if (key.key === 'Escape') this.render(); });
    }

    navigatorDragOver(event, row, node) {
        if (!this.navigatorDragId || this.navigatorDragId === node.id) return;
        event.preventDefault(); event.dataTransfer.dropEffect = 'move';
        const rect = row.getBoundingClientRect();
        const ratio = (event.clientY - rect.top) / Math.max(rect.height, 1);
        const position = ratio < .25 ? 'before' : ratio > .75 ? 'after' : 'inside';
        row.dataset.inkNavDrop = position;
        row.classList.add('is-drop-target');
    }

    navigatorDrop(event, row, node) {
        event.preventDefault(); row.classList.remove('is-drop-target');
        const dragId = this.navigatorDragId; this.navigatorDragId = null;
        if (!dragId || dragId === node.id) return;
        const dragNode = this.runtime.document.get(dragId);
        if (!dragNode) return;
        const position = row.dataset.inkNavDrop || 'before';
        delete row.dataset.inkNavDrop;
        // Cannot move a node into itself or a descendant.
        if (dragNode && this.runtime.document.pathTo(node.id).some((ancestor) => ancestor.id === dragId)) return;
        if (position === 'inside') {
            if (!this.runtime.elements.get(node.type).acceptsChildren) return;
            this.runtime.move(dragId, { parentId: node.id, index: node.children?.length || 0 });
        } else {
            const parent = this.runtime.document.parentOf(node.id);
            const siblings = parent ? parent.children : this.runtime.document.data.children;
            const index = siblings.findIndex((sibling) => sibling.id === node.id) + (position === 'after' ? 1 : 0);
            this.runtime.move(dragId, { parentId: parent?.id || null, index });
        }
    }

    openNavigatorMenu(event, node, button) {
        this.closeNavigatorMenu();
        const menu = document.createElement('div'); menu.className = 'ink-navigator-context-menu'; menu.dataset.inkEditorOnly = '';
        const selectedIds = [...this.runtime.selection.selectedIds];
        const canGroup = this.runtime.canGroupSelection(selectedIds);
        const actions = [
            ['edit', 'edit', 'Edit', () => this.runtime.selection.select(node.id)],
            ...(canGroup ? [['frame', 'crop', 'Frame selected layers', () => this.runtime.frameSelection(selectedIds)]] : []),
            ...(node.type === 'frame' && node.settings?.frameSelection ? [['unframe', 'ungroup', 'Unframe', () => this.runtime.unframe(node.id)]] : []),
            ...(canGroup ? [['group', 'group', 'Group selected layers', () => this.runtime.groupSelection(selectedIds)]] : []),
            ...(node.type === 'group' && node.settings?.grouping ? [['ungroup', 'ungroup', 'Ungroup', () => this.runtime.ungroup(node.id)]] : []),
            ['duplicate', 'content_copy', 'Duplicate', () => this.runtime.duplicate(node.id)],
            ['copy', 'content_copy', 'Copy', () => this.runtime.copy(node.id)],
            ['paste', 'content_paste', 'Paste', () => this.runtime.paste(node.id)],
            ['rename', 'edit_note', 'Rename', () => this.renameNavigatorNode(node, button)],
            ['delete', 'delete', 'Delete', () => this.runtime.remove(node.id)],
        ];
        actions.forEach(([action, icon, label, run]) => {
            const item = document.createElement('button'); item.type = 'button'; item.dataset.action = action;
            const actionIcon = renderIcon(document, `lucide:${lucideName(icon)}`, 'ink-v2-navigator-icon');
            const actionLabel = document.createElement('span'); actionLabel.textContent = label;
            item.append(actionIcon, actionLabel);
            item.addEventListener('click', () => { run(); this.closeNavigatorMenu(); });
            menu.appendChild(item);
        });
        document.body.appendChild(menu);
        menu.style.left = `${Math.min(event.clientX, window.innerWidth - 180)}px`;
        menu.style.top = `${Math.min(event.clientY, window.innerHeight - menu.offsetHeight - 8)}px`;
        this._navigatorMenu = menu;
    }

    closeNavigatorMenu() { if (this._navigatorMenu) { this._navigatorMenu.remove(); this._navigatorMenu = null; } }

    navigatorKeydown(event, wrapper) {
        if (event.key === 'Escape') { this.closeNavigatorMenu(); return; }
        const rows = Array.from(wrapper.querySelectorAll('[data-ink-navigator-id]'));
        const active = document.activeElement;
        const index = rows.indexOf(active);
        if (index === -1) return;
        if (event.key === 'ArrowDown') { rows[Math.min(index + 1, rows.length - 1)]?.focus(); event.preventDefault(); }
        else if (event.key === 'ArrowUp') { rows[Math.max(index - 1, 0)]?.focus(); event.preventDefault(); }
        else if (event.key === 'Enter') { active.click(); event.preventDefault(); }
        else if (event.key === 'F2') { active.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); event.preventDefault(); }
        else if (event.key === 'Delete' || event.key === 'Backspace') {
            const id = active.dataset.inkNavigatorId;
            if (id) { this.runtime.remove(id); event.preventDefault(); }
        }
    }

    destroy() { this.abort.abort(); this.renderAbort.abort(); this.unsubscribers.forEach((unsubscribe) => unsubscribe()); this.unsubscribers = []; this.container.replaceChildren(); }
}
