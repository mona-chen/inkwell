import { optionLabel } from './optionLabels.js';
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
import { layoutInspector } from './inspectorLayout.js';
import { structuredValue } from './cssValues.js';
import { align, alignmentPatches } from './layerActions.js';

const instancesCount = (document, componentId) => instancesOf(document, componentId).length;

const labelFor = optionLabel;
const valueFor = (option) => typeof option === 'object' ? option.value : option;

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


const crowded = (options = []) => !options.some((option) => option?.icon) && options.length > 3 && options.reduce((sum, option) => sum + labelFor(option).length, 0) > 18;
const blankChoice = (value) => value === undefined || value === null || value === '';

export default class PanelManager {
    constructor({ runtime, container, role = 'main' } = {}) {
        this.runtime = runtime;
        this.container = container;
        this.role = role; // 'main' (left panel: elements/site/history) | 'settings' | 'navigator' (Navigator window)
        this.route = role === 'settings' ? 'settings' : role === 'navigator' ? 'navigator' : 'elements';
        this.openSections = new Map();
        this.activeState = 'base'; // the inspector's one state selector: 'base' | 'hover' | 'focus' | 'state:open'
        // Properties the author added from a section's "+" and has not given a value yet, per layer.
        this.pinnedControls = new Map();
        this.searchOpen = false;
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

    // Changing a value redraws the panel, which used to drop the keyboard back to the page on every
    // Tab. Remember which field comes next, let the change land, then go there.
    onTab(event) {
        if (event.key !== 'Tab' || event.metaKey || event.ctrlKey || event.altKey) return;
        const field = event.target.closest?.('input, select, textarea'); if (!field || !this.container.contains(field)) return;
        const usable = (scope) => [...scope.querySelectorAll('input:not([type="hidden"]), select, textarea')].filter((item) => !item.disabled && item.tabIndex >= 0 && item.getClientRects().length);
        const all = usable(this.container); const next = all[all.indexOf(field) + (event.shiftKey ? -1 : 1)]; if (!next) return;
        event.preventDefault();
        const row = next.closest('.ink-v2-control'); const name = row?.dataset.inkControl; const at = row ? usable(row).indexOf(next) : -1;
        field.blur();
        requestAnimationFrame(() => {
            const home = next.isConnected ? null : [...this.container.querySelectorAll('.ink-v2-control')].find((item) => item.dataset.inkControl === name);
            const target = next.isConnected ? next : home && (usable(home)[at] || usable(home)[0]);
            target?.focus(); if (target?.matches('input')) { try { target.select(); } catch (_) { /* not a text field */ } }
        });
    }

    mount() {
        this.container.addEventListener('keydown', (event) => this.onTab(event), { signal: this.abort.signal });
        this.container.addEventListener('input', () => { this.typing = true; }, { signal: this.abort.signal, capture: true });
        ['change', 'focusin'].forEach((name) => this.container.addEventListener(name, () => { this.typing = false; }, { signal: this.abort.signal, capture: true }));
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
        this.redrawing = true; try { this.container.replaceChildren(); } finally { this.redrawing = false; }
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
            input.setAttribute('aria-label', label);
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
        const transitionSelect = document.createElement('select'); transitionSelect.setAttribute('aria-label', 'Page transition');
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
        if (!root) return bar; // "Create component" is the icon beside the layer's name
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
            empty.innerHTML = '<span class="material-symbols-rounded">touch_app</span><h2>Make it yours</h2><p>Select a layer to adjust its layout, appearance, and behavior. Double-click text to write on the canvas. The keys you know from Framer and Figma work here: press ? to see them.</p><button type="button" data-start="frame">Draw a frame <kbd>F</kbd></button><button type="button" data-start="stack">Draw a stack <kbd>S</kbd></button><button type="button" data-start="text">Add text <kbd>T</kbd></button><button type="button" data-start="elements">Explore elements <kbd>I</kbd></button>';
            empty.querySelectorAll('[data-start]').forEach((button) => button.addEventListener('click', () => {
                if (button.dataset.start === 'elements') this.runtime.events.emit('library:open', {});
                else this.runtime.commands?.find((command) => command.id === `${button.dataset.start}-tool`)?.run();
            }));
            return empty;
        }
        const definition = this.runtime.elements.get(node.type);
        const selectedCount = this.runtime.selection.selectedIds.size;
        const titleSuffix = selectedCount > 1 ? ` <small style="opacity:.6">(${selectedCount})</small>` : '';
        const wrapper = document.createElement('div');
        wrapper.innerHTML = `<div class="ink-v2-element-title"><button type="button" data-back aria-label="Back to elements"><span class="material-symbols-rounded">arrow_back</span></button><span class="ink-v2-edit-label">Edit</span><strong>${definition.title}${titleSuffix}</strong></div><div class="ink-v2-controls"></div>`;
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
        const head = document.createElement('div'); head.className = 'ink-inspector-head';
        const tool = (icon, label, onClick, pressed = null) => {
            const button = document.createElement('button'); button.type = 'button'; button.className = 'ink-inspector-tool'; button.title = label; button.setAttribute('aria-label', label);
            if (pressed !== null) button.setAttribute('aria-pressed', String(pressed));
            button.appendChild(renderIcon(document, `lucide:${icon}`, 'ink-studio-icon')); button.addEventListener('click', onClick); head.appendChild(button); return button;
        };
        head.appendChild(name);
        if (selectedCount > 1) { const count = document.createElement('span'); count.className = 'ink-inspector-count'; count.textContent = `${selectedCount} layers`; head.appendChild(count); }
        if (!this.runtime.componentOf(node.id) && !['header', 'footer'].includes(node.type)) tool('component', 'Create component (⌥⌘K)', () => this.runtime.performElementAction('create-component', node.id));
        const searchButton = tool('search', 'Search properties', () => {
            this.searchOpen = !this.searchOpen; if (!this.searchOpen) this.controlFilter = '';
            this.render(); if (this.searchOpen) this.container.querySelector('.ink-v2-control-search input')?.focus();
        }, this.searchOpen);
        searchButton.dataset.inspectorSearch = '';
        identity.append(head, path, this.renderComponentBar(node)); wrapper.querySelector('.ink-v2-element-title').replaceWith(identity);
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
            ...definition.controls.filter((control) => control.states).flatMap((control) => Array.isArray(control.states) ? control.states : ['base', 'hover']),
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
        // What a shape is for: its points, and joining it with the others that are selected.
        const shapeActions = ['unite', 'subtract', 'intersect', 'exclude', ...(node.type === 'vector' || node.type === 'svg' ? ['edit-shape'] : [])]
            .map((id) => this.runtime.commands?.find((command) => command.id === id)).filter((command) => command?.when());
        if (shapeActions.length) {
            const row = document.createElement('div'); row.className = 'ink-inspector-shape'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Shape');
            shapeActions.forEach((command) => { const button = document.createElement('button'); button.type = 'button'; button.textContent = typeof command.label === 'function' ? command.label() : command.label; button.addEventListener('click', () => command.run()); row.appendChild(button); });
            identity.after(row);
        }
        if (['div', 'section', 'column'].includes(node.type) && !definition.controls.some((control) => control.type === 'layout-flow')) {
            const layout = document.createElement('section'); layout.className = 'ink-inspector-layout'; layout.innerHTML = '<strong>Layout</strong><div role="group" aria-label="Layout mode"></div>';
            const device = this.runtime.responsive.device;
            const base = { ...node.styles.desktop?.base, ...(device === 'tablet' || device === 'mobile' ? node.styles.tablet?.base : {}), ...(device === 'mobile' ? node.styles.mobile?.base : {}) };
            const active = base.display === 'flex' ? (base['flex-direction'] === 'row' ? 'Row' : 'Stack') : base.display === 'grid' ? 'Grid' : base.display === 'masonry' ? 'Masonry' : 'Flow';
            [['Flow', { display: 'block' }], ['Row', { display: 'flex', 'flex-direction': 'row' }], ['Stack', { display: 'flex', 'flex-direction': 'column' }], ['Grid', { display: 'grid', 'grid-template-columns': 'repeat(2, minmax(0, 1fr))' }], ['Masonry', { display: 'masonry' }]].forEach(([label, patch]) => {
                const button = document.createElement('button'); button.type = 'button'; button.textContent = label; button.setAttribute('aria-pressed', String(active === label));
                button.addEventListener('click', () => this.runtime.update(node.id, { styles: { [device]: { base: patch } } }, `Set ${label.toLowerCase()} layout`)); layout.querySelector('div').appendChild(button);
            });
            identity.after(layout);
        }
        const controlsHost = wrapper.querySelector('.ink-v2-controls');
        const placed = this.inspectorSections(node, definition);
        this.sectionControls = new Map(placed.map((section) => [section.name, section.entries.map((entry) => entry.control)]));
        const search = document.createElement('div'); search.className = 'ink-v2-control-search'; search.hidden = !this.searchOpen && !this.controlFilter;
        const searchIcon = document.createElement('span'); searchIcon.className = 'material-symbols-rounded'; searchIcon.setAttribute('aria-hidden', 'true'); searchIcon.textContent = 'search';
        const searchInput = document.createElement('input'); searchInput.type = 'search'; searchInput.value = this.controlFilter;
        searchInput.placeholder = 'Search every property'; searchInput.setAttribute('aria-label', 'Search properties');
        const searchCount = document.createElement('span'); searchCount.className = 'ink-v2-control-search-count';
        search.append(searchIcon, searchInput, searchCount); controlsHost.before(search);
        const empty = document.createElement('p'); empty.className = 'ink-v2-control-search-empty'; empty.hidden = true;

        // Rows are built when they are first needed, so a layer with sixty properties costs only
        // the handful on screen until the author searches.
        const buildRow = (entry, section) => {
            if (entry.row) return entry.row;
            const { control } = entry;
            const stateList = Array.isArray(control.states) ? control.states : ['base', 'hover'];
            const state = control.states ? ([...stateList, ...declaredStates].includes(this.activeState) ? this.activeState : 'base') : control.state;
            entry.row = this.renderControl(state ? { ...control, state } : control, node);
            if (entry.optional) this.attachRemove(entry, node);
            const next = section.entries.slice(section.entries.indexOf(entry) + 1).find((item) => item.row);
            section.element.insertBefore(entry.row, next?.row || null);
            return entry.row;
        };
        placed.forEach((section) => {
            const element = document.createElement('details'); element.className = 'ink-v2-control-section'; section.element = element;
            element.dataset.section = section.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
            const visible = section.entries.filter((entry) => entry.shown);
            const addable = section.entries.filter((entry) => !entry.shown && entry.relevant);
            if (!visible.length && !addable.length) element.hidden = true;
            const summary = document.createElement('summary');
            const title = document.createElement('span'); title.textContent = section.name; summary.appendChild(title);
            if (addable.length) {
                const add = document.createElement('button'); add.type = 'button'; add.className = 'ink-inspector-add'; add.title = `Add to ${section.name}`; add.setAttribute('aria-label', add.title); add.setAttribute('aria-haspopup', 'menu');
                add.appendChild(renderIcon(document, 'lucide:plus', 'ink-studio-icon'));
                add.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); this.openAddMenu(add, section.name, addable, node); });
                summary.appendChild(add);
            } else if (visible.length) {
                const chevron = document.createElement('span'); chevron.className = 'ink-v2-section-chevron'; chevron.setAttribute('aria-hidden', 'true'); chevron.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 6.5 3.5 3.5 3.5-3.5"/></svg>'; summary.appendChild(chevron);
            }
            element.appendChild(summary);
            const key = `${node.type}:${section.name}`;
            element.classList.toggle('is-empty', !visible.length);
            element.open = visible.length > 0 && (this.openSections.has(key) ? this.openSections.get(key) : section.open);
            // An empty section has nothing to unfold: its whole header is the "+".
            summary.addEventListener('click', (event) => {
                if (!element.classList.contains('is-empty') || searchInput.value.trim()) return;
                event.preventDefault(); if (event.target.closest('.ink-inspector-add')) return;
                summary.querySelector('.ink-inspector-add')?.click();
            });
            element.addEventListener('toggle', () => { if (element.isConnected && !this.controlFilter && visible.length) this.openSections.set(key, element.open); });
            controlsHost.appendChild(element);
            if (section.name === 'Position') element.appendChild(this.renderAlignBar());
            visible.forEach((entry) => buildRow(entry, section));
        });
        controlsHost.appendChild(empty);
        const applyFilter = () => {
            const query = searchInput.value.trim().toLowerCase();
            this.controlFilter = query;
            let shown = 0, total = 0;
            placed.forEach((section) => {
                let any = false;
                section.entries.forEach((entry) => {
                    total += 1;
                    const match = query ? entry.text.includes(query) : entry.shown;
                    if (match) { buildRow(entry, section); any = true; shown += 1; }
                    if (entry.row) entry.row.hidden = !match;
                });
                if (query) { section.element.hidden = !any; if (any) section.element.open = true; }
            });
            searchCount.textContent = query ? `${shown} of ${total}` : '';
            empty.hidden = !(query && !shown); empty.textContent = `No property matches “${query}”.`;
        };
        searchInput.addEventListener('input', () => { if (searchInput.value.trim()) applyFilter(); else { this.controlFilter = ''; this.render(); this.container.querySelector('.ink-v2-control-search input')?.focus(); } });
        searchInput.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.stopPropagation(); this.controlFilter = ''; this.searchOpen = false; this.render(); } });
        if (this.controlFilter) applyFilter();
        return wrapper;
    }

    // This layer's controls, normalised (one fill editor, one size editor) and laid out in sections.
    inspectorSections(node, definition) {
        let controls = definition.controls.filter((control) => this.controlIsActive(control, node));
        if (node.type !== 'shader' && !controls.some((control) => control.type === 'background')) {
            controls = controls.filter((control) => control.part || !['background-color', 'background-image'].includes(control.name));
            if (node.type !== 'vector' && !controls.some((control) => control.name === 'background-color')) controls.push({ name: 'background', type: 'background', target: 'styles', tab: 'style', section: 'Fill', label: 'Fill' });
        }
        // Named style metadata resolves to the explicit part. Rendering the inherited
        // advanced version too produces two editors for the very same property.
        controls = controls.filter((control) => control.part || !definition.controls.some((other) => other.part && other.name === control.name && other.target === control.target));
        if (controls.some((control) => control.type === 'alignment-gap')) {
            // The stack editor already holds padding and clipping; size moves to its own section.
            controls = controls.filter((control) => !['padding', 'overflow'].includes(control.name)).map((control) => (control.type === 'alignment-gap' ? { ...control, hideSizing: true } : control));
            if (!controls.some((control) => control.type === 'resizing')) controls.push({ name: '__resizing', type: 'resizing', target: 'styles', tab: 'advanced', section: 'Layout', label: 'Size', responsive: true });
        }
        const parent = this.runtime.document.parentOf(node.id);
        const host = this.runtime.canvas?.instances?.get(node.id)?.element?.parentElement;
        const parentDisplay = host?.ownerDocument?.defaultView?.getComputedStyle(host).display || (parent ? '' : 'block');
        this.freshNodes ||= new Map();
        if (!this.freshNodes.has(node.type)) { let fresh = null; try { fresh = this.runtime.create(node.type); } catch (_) {} this.freshNodes.set(node.type, fresh); }
        return layoutInspector(controls, { node, fresh: this.freshNodes.get(node.type), parentDisplay, pinned: this.pinnedControls.get(node.id) });
    }

    // Put a property on screen (adding it if it was behind "+") and hand it the keyboard.
    revealControl(name) {
        const node = this.runtime.document.get(this.runtime.selection.selectedId);
        if (!node) return false;
        const section = this.inspectorSections(node, this.runtime.elements.get(node.type)).find((item) => item.entries.some((entry) => entry.control.name === name));
        if (!section) return false;
        if (!this.pinnedControls.has(node.id)) this.pinnedControls.set(node.id, new Set());
        this.pinnedControls.get(node.id).add(name); this.openSections.set(`${node.type}:${section.name}`, true); this.controlFilter = '';
        this.render();
        const row = this.container.querySelector(`.ink-v2-control[data-ink-control="${CSS.escape(name.replace(/[^a-z0-9-]+/gi, '-'))}"]`);
        row?.scrollIntoView({ block: 'nearest' }); row?.querySelector('input:not([type="hidden"]), select, textarea, button:not(.ink-v2-control-menu-trigger):not(.ink-inspector-remove):not(.ink-v2-responsive-trigger)')?.focus({ preventScroll: true });
        return true;
    }

    // The "+" of a section: every property it can still take, one click each.
    openAddMenu(trigger, title, entries, node) {
        this.closeAddMenu();
        // One thing to add needs no menu.
        if (entries.length === 1) { this.revealControl(entries[0].control.name, node); return; }
        const menu = document.createElement('div'); menu.className = 'ink-inspector-add-menu'; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', `Add to ${title}`);
        entries.forEach((entry) => {
            const item = document.createElement('button'); item.type = 'button'; item.setAttribute('role', 'menuitem'); item.textContent = entry.control.label || entry.control.name;
            item.addEventListener('click', () => { this.closeAddMenu(); this.revealControl(entry.control.name, node); });
            menu.appendChild(item);
        });
        document.body.appendChild(menu);
        const rect = trigger.getBoundingClientRect();
        menu.style.left = `${Math.max(8, rect.right - menu.offsetWidth)}px`; menu.style.top = `${Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - menu.offsetHeight - 8))}px`;
        const outside = (event) => { if (!menu.contains(event.target) && !trigger.contains(event.target)) this.closeAddMenu(); };
        const keys = (event) => {
            if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); this.closeAddMenu(); trigger.focus(); return; }
            if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
            event.preventDefault(); const items = [...menu.children]; const at = items.indexOf(document.activeElement);
            items[(at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
        };
        document.addEventListener('pointerdown', outside, true); menu.addEventListener('keydown', keys);
        this.addMenu = { menu, off: () => document.removeEventListener('pointerdown', outside, true) };
        menu.firstElementChild?.focus();
    }

    renderSelectFor(control, node, row) {
        const drawn = this.renderControl({ ...control, type: 'select' }, node); row.replaceWith(drawn); return drawn;
    }

    // The six align buttons design tools keep at the top of the panel. Those that cannot move
    // this layer (a stack decides its own order) are greyed out instead of doing nothing.
    renderAlignBar() {
        const bar = document.createElement('div'); bar.className = 'ink-inspector-align'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Align');
        [['left', 'align-start-vertical', 'left', 'A'], ['center', 'align-center-vertical', 'centre', 'H'], ['right', 'align-end-vertical', 'right', 'D'], ['top', 'align-start-horizontal', 'top', 'W'], ['middle', 'align-center-horizontal', 'middle', 'V'], ['bottom', 'align-end-horizontal', 'bottom', 'S']].forEach(([edge, icon, label, key]) => {
            const button = document.createElement('button'); button.type = 'button'; button.title = `Align ${label} (⌥${key})`; button.setAttribute('aria-label', `Align ${label}`);
            button.disabled = !alignmentPatches(this.runtime, edge).length;
            button.appendChild(renderIcon(document, `lucide:${icon}`, 'ink-studio-icon')); button.addEventListener('click', () => align(this.runtime, edge)); bar.appendChild(button);
        });
        return bar;
    }

    closeAddMenu() { if (this.addMenu) { this.addMenu.off(); this.addMenu.menu.remove(); this.addMenu = null; } }

    // The other half of "+": take an added property away again, value and all, in one undo step.
    attachRemove(entry, node) {
        const { control, row } = entry;
        const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'ink-inspector-remove'; remove.title = `Remove ${control.label || control.name}`; remove.setAttribute('aria-label', remove.title);
        remove.appendChild(renderIcon(document, 'lucide:minus', 'ink-studio-icon'));
        remove.addEventListener('click', (event) => {
            event.preventDefault(); event.stopPropagation();
            this.pinnedControls.get(node.id)?.delete(control.name);
            if (entry.set) this.clearControl(control, node);
            this.render();
        });
        row.classList.add('is-optional'); row.appendChild(remove); // drawn in the margin left of the name
    }

    // Clear a property on every screen size and state, so removing it leaves nothing behind.
    clearControl(control, node) {
        const ids = [...this.runtime.selection.selectedIds].filter((id) => this.runtime.document.get(id)?.type === node.type);
        const onSettings = control.target === 'settings' || (control.target !== 'styles' && control.tab === 'content');
        this.runtime.history.begin(`Remove ${control.label || control.name}`);
        (ids.length ? ids : [node.id]).forEach((id) => {
            const live = this.runtime.document.get(id);
            if (onSettings) { this.runtime.update(id, { settings: { [control.name]: structuredClone(this.freshNodes?.get(node.type)?.settings?.[control.name] ?? control.default ?? '') } }, 'Remove property'); return; }
            const styles = {};
            Object.entries(live.styles || {}).forEach(([device, states]) => Object.entries(states || {}).forEach(([state, values]) => {
                if (values && typeof values === 'object' && control.name in values) ((styles[device] ||= {})[state] ||= {})[control.name] = '';
            }));
            this.runtime.update(id, { styles }, 'Remove property');
        });
        this.runtime.history.commit();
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

    currentValue(control, node) { return structuredValue(control.name, this.storedValue(control, node)); }

    storedValue(control, node) {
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
        // A redraw takes the field out from under the cursor, and its blur would write the old value
        // back over an undo, a teammate or the AI. Only text still being typed is kept.
        if (this.redrawing && !this.typing) return;
        const live = this.runtime.document.get(node.id);
        if (!live) return;
        const same = (target) => { const now = this.storedValue(control, target); return blankChoice(value) ? blankChoice(now) : JSON.stringify(now) === JSON.stringify(value); };
        // Batch edit: when multiple elements are selected, apply to all that share
        // the same element type (so button-specific controls don't accidentally apply
        // to a heading).
        const ids = [...this.runtime.selection.selectedIds];
        const targets = ids.length > 1
            ? ids.map((id) => this.runtime.document.get(id)).filter((n) => n && n.type === node.type)
            : [node];
        // Leaving a field without changing it is not an edit: no undo step, no unsaved draft.
        targets.filter((target) => !same(target)).forEach((target) => {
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
        const siblings = this.sectionControls?.get(control.section) || [control];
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
        // Copy, paste and reset sit on right-click, as in Framer. A button floating over the row
        // covered whatever the row keeps at its right edge; it now shows for keyboard users only.
        const name = row.querySelector(':scope > label, :scope > .ink-v2-control-label'); if (name && !name.title) name.title = 'Right-click to copy, paste or reset';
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
        row.addEventListener('contextmenu', (event) => {
            if (event.target.closest('input:not([type="range"]):not([type="checkbox"]), textarea')) return; // the browser's own menu
            event.preventDefault(); event.stopPropagation(); open();
        });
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
            (control.options || []).forEach((option) => { const item = document.createElement('option'); item.value = valueFor(option); item.textContent = labelFor(option); input.appendChild(item); });
            // An inherited choice reads as what the page really shows ("Geist", "400"), in grey,
            // rather than as an empty box.
            if (blankChoice(value) && control.target === 'styles' && !(control.options || []).some((option) => valueFor(option) === '')) {
                const shown = this.computedValue(control, node).split(',')[0].replace(/["']/g, '').trim();
                const match = (control.options || []).find((option) => valueFor(option) === shown);
                input.prepend(new Option(match ? labelFor(match) : labelFor(shown || 'Inherited'), '', true, true)); input.classList.add('is-inherited');
            }
            input.value = value !== '' && value !== undefined && value !== null ? value : (control.default ?? '');
            // Nothing chosen, or a value this list does not offer: say so instead of showing an empty box.
            if (input.selectedIndex < 0) { input.prepend(new Option(blankChoice(value) ? 'Default' : String(value), blankChoice(value) ? '' : String(value), true, true)); input.classList.toggle('is-inherited', blankChoice(value)); }
        } else if (control.type === 'choose' && crowded(control.options)) {
            // Four or more words side by side get cut off; the same choices fit in a list.
            return this.renderSelectFor(control, node, row);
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
            if (input.value === '' && control.type !== 'color') { const shown = this.computedValue(control, node); const authored = control.placeholder; if (shown && !authored && shown !== 'normal' && shown !== 'auto' && shown !== 'none') input.placeholder = shown.replace(/-?\d+\.\d{3,}/g, (n) => String(Math.round(n * 100) / 100)); }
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
        this.runtime.events.emit('canvas:reveal', { id });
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

    openNavigatorMenu(event) { this.runtime.contextMenu?.menu.open({ x: event.clientX, y: event.clientY }); }


    navigatorKeydown(event, wrapper) {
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
