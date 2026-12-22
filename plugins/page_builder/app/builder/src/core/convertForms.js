// The site's Convert forms, shared by the panel's picker, the canvas preview and the publish check.
// Loaded once per editing session, and again when the author returns from creating one in Convert.

const listeners = new Set();
const state = { status: 'idle', forms: [], newUrl: '' };
let request = null;
let awaitingReturn = false;

const clientConfig = () => (typeof window !== 'undefined' && window.inkBuilderClientConfig?.convert) || {};
const notify = () => listeners.forEach((listener) => listener(state));

export const convertForms = {
    get enabled() { return Boolean(clientConfig().enabled); },
    get state() { return state; },
    find(id) { return state.forms.find((form) => form.id === id) || null; },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    load() {
        if (!this.enabled) return Promise.resolve(state);
        if (request) return request;
        state.status = state.forms.length ? 'ready' : 'loading'; notify();
        request = fetch('/convert/forms', { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
            .then((response) => response.json().then((body) => { if (!response.ok || !body.ok) throw new Error('unavailable'); return body; }))
            .then((body) => { Object.assign(state, { status: 'ready', forms: body.forms || [], newUrl: body.new_url || '' }); })
            .catch(() => { state.status = 'error'; })
            .then(() => { request = null; notify(); return state; });
        return request;
    },
    // Open Convert in a new tab, then pick up what changed there when the author comes back.
    visit(url) {
        if (!url) return;
        window.open(url, '_blank', 'noopener');
        if (awaitingReturn) return;
        awaitingReturn = true;
        window.addEventListener('focus', () => { awaitingReturn = false; this.load(); }, { once: true });
    },
};

export const formNodes = (nodes = []) => nodes.flatMap((node) => [...(node.type === 'convert-form' ? [node] : []), ...formNodes(node.children)]);

// Forms on the page that visitors would not see: none chosen, or the chosen one isn't live in Convert.
export function formProblems(nodes, { status, forms } = state) {
    return formNodes(nodes).flatMap((node) => {
        const id = String(node.settings?.form_id || '').trim();
        if (!id) return [{ node: node.id, reason: 'missing' }];
        if (status !== 'ready') return [];
        const form = forms.find((entry) => entry.id === id);
        if (!form) return [{ node: node.id, reason: 'gone' }];
        return form.status === 'published' ? [] : [{ node: node.id, reason: 'draft', name: form.name, url: form.edit_url }];
    });
}

const COLOR = /^#[0-9a-f]{3,8}$/i;

const SAMPLE_BLOCKS = [{ type: 'text', label: 'First name' }, { type: 'email', label: 'Email address' }, { type: 'submit', text: 'Send it to me' }];

// "Match this page" previews with Convert's own class names, so the canvas and the live page are
// drawn by the same rules. Before a form is chosen it shows sample fields, so the design still reads.
function matchedPreview(domDocument, id, settings) {
    const make = (tag, className, text) => { const element = domDocument.createElement(tag); element.className = className; if (text) element.textContent = text; return element; };
    const form = convertForms.find(id);
    const root = make('div', 'cv-form'); const content = make('div', 'cv-content'); root.append(content);
    const hint = form ? (form.status === 'published' ? '' : 'Draft in Convert, hidden from visitors') : !id ? 'Sample fields. Choose your Convert form in the panel.' : state.status === 'ready' ? 'This form is no longer in Convert' : '';
    if (hint) content.append(make('div', 'cv-block ink-form-hint', hint));
    (form?.blocks || SAMPLE_BLOCKS).forEach((block) => {
        const wrap = make('div', 'cv-block');
        if (block.type === 'heading') wrap.append(make('h2', block.size || 'medium', block.text));
        else if (block.type === 'submit') wrap.append(make('span', 'cv-submit', block.text || 'Submit'));
        else if (block.type === 'consent') { const label = make('label', 'cv-consent'); label.append(make('span', 'ink-form-box'), make('span', '', block.text)); wrap.append(label); }
        else if (block.label) { const label = make('label', ''); label.append(make('span', '', `${block.label}${block.required ? ' *' : ''}`), make('span', 'ink-form-field', block.placeholder || '\u00a0')); wrap.append(label); }
        else if (block.text) wrap.append(make('p', '', block.text));
        else return;
        content.append(wrap);
    });
    return root;
}

// A likeness of the form for the canvas; the live one is drawn by Convert's own script.
export function formPreview(domDocument, id, settings = {}) {
    if (settings.look === 'page') return matchedPreview(domDocument, id, settings);
    const make = (tag, css, text) => { const element = domDocument.createElement(tag); element.style.cssText = css; if (text) element.textContent = text; return element; };
    const form = convertForms.find(id);
    if (!form) {
        const text = !id ? 'Choose a Convert form' : state.status === 'ready' ? 'This form is no longer in Convert' : 'Convert form';
        const hint = !id ? 'Select this layer, then pick one in the panel. Visitors see nothing here until you do.' : '';
        const box = make('div', 'display:grid;gap:4px;place-content:center;justify-items:center;min-height:120px;padding:20px;border:1.5px dashed color-mix(in srgb,currentColor 35%,transparent);border-radius:12px;text-align:center;font:600 15px/1.4 system-ui,sans-serif;');
        box.append(make('span', '', text)); if (hint) box.append(make('span', 'font-weight:400;font-size:13px;opacity:.7;', hint));
        return box;
    }
    const style = form.style || {};
    const pick = (value, fallback) => (COLOR.test(value || '') ? value : fallback);
    const radius = `${Math.min(40, Math.max(0, Number.parseInt(style.radius, 10) || 8))}px`;
    const width = Math.min(1200, Math.max(240, Number.parseInt(style.width, 10) || 520));
    const align = ['center', 'right'].includes(style.alignment) ? style.alignment : 'left';
    const box = make('div', `display:grid;gap:14px;box-sizing:border-box;width:100%;max-width:${width}px;margin:0 auto;padding:24px;border:1px solid rgba(0,0,0,.1);border-radius:${radius};background:${pick(style.background, '#ffffff')};color:${pick(style.text_color, '#14161a')};font:400 14px/1.5 system-ui,sans-serif;text-align:${align};`);
    if (form.status !== 'published') box.append(make('span', 'justify-self:start;padding:3px 10px;border-radius:99px;background:#fff3d6;color:#7a4b00;font-size:12px;font-weight:600;', 'Draft in Convert, hidden from visitors'));
    (form.blocks || []).forEach((block) => {
        if (block.type === 'heading') box.append(make('strong', 'font-size:20px;line-height:1.25;', block.text));
        else if (block.type === 'submit') box.append(make('span', `padding:12px 16px;border-radius:${radius};background:${pick(style.primary_color, '#14161a')};color:#fff;text-align:center;font-weight:600;`, block.text || 'Submit'));
        else if (block.type === 'consent') box.append(make('span', 'font-size:12px;opacity:.75;', `☐ ${block.text || ''}`));
        else if (block.label) {
            const field = make('span', 'display:grid;gap:5px;');
            field.append(make('span', 'font-size:13px;font-weight:600;', `${block.label}${block.required ? ' *' : ''}`), make('span', `min-height:20px;padding:10px 12px;border:1px solid rgba(128,128,128,.4);border-radius:${radius};opacity:.6;`, block.placeholder || ''));
            box.append(field);
        } else if (block.text) box.append(make('span', '', block.text));
    });
    return box;
}

// Panel control: the form list, with creating and editing one step away in Convert.
export function convertFormPicker(panel, control, node, value, row) {
    const wrapper = document.createElement('div'); wrapper.className = 'ink-form-picker'; row.appendChild(wrapper);
    const action = (text, handler, className = '') => { const button = document.createElement('button'); button.type = 'button'; button.textContent = text; button.className = className; button.addEventListener('click', handler); return button; };
    const note = (text) => { const element = document.createElement('p'); element.textContent = text; return element; };
    const draw = () => {
        const { status, forms, newUrl } = state;
        const current = String(panel.runtime.document.get(node.id)?.settings?.form_id || '');
        wrapper.replaceChildren();
        if (!convertForms.enabled) { wrapper.append(note('This site isn’t connected to Convert.')); return; }
        if (status === 'loading' || status === 'idle') { wrapper.append(note('Loading your forms…')); return; }
        if (status === 'error') { wrapper.append(note('Your forms couldn’t be loaded from Convert.'), action('Try again', () => convertForms.load())); return; }
        const list = document.createElement('div'); list.className = 'ink-form-picker-list'; list.setAttribute('role', 'radiogroup'); list.setAttribute('aria-label', 'Convert form');
        forms.forEach((form) => {
            const option = action('', () => { panel.setValue(control, node, form.id); draw(); }); const active = form.id === current;
            option.classList.toggle('is-active', active); option.setAttribute('role', 'radio'); option.setAttribute('aria-checked', String(active));
            const name = document.createElement('strong'); name.textContent = form.name;
            const detail = document.createElement('span'); detail.textContent = [form.status === 'published' ? 'Live' : form.status === 'paused' ? 'Paused' : 'Draft', form.kind === 'popup' ? 'opens as a popup' : ''].filter(Boolean).join(' · ');
            option.append(name, detail); list.append(option);
        });
        const chosen = convertForms.find(current);
        if (forms.length) wrapper.append(list); else wrapper.append(note('You have no forms yet. Create one in Convert and it will appear here.'));
        if (current && !chosen) wrapper.append(note('The form chosen before is no longer in Convert. Pick another.'));
        if (chosen && chosen.status !== 'published') wrapper.append(note('Visitors won’t see this form until you publish it in Convert.'));
        const actions = document.createElement('div'); actions.className = 'ink-form-picker-actions';
        if (chosen) actions.append(action('Edit in Convert', () => convertForms.visit(chosen.edit_url)));
        actions.append(action('Create a form', () => convertForms.visit(newUrl), forms.length ? '' : 'is-primary'));
        wrapper.append(actions);
    };
    draw();
    const off = convertForms.subscribe(() => { if (wrapper.isConnected) draw(); else off(); });
    if (state.status === 'idle') convertForms.load();
    return row;
}
