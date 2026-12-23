// Every word a visitor can read, as the settings it lives in: { id, path, value }. Markup inside a
// value is never searched or changed, only the text between its tags.
const TEXT_CONTROLS = new Set(['text', 'textarea', 'wysiwyg', 'text-editor', 'inline-text']);
const NOT_WORDS = /^(css|custom)|(id|class|classes|url|href|src|selector|key|anchor|slug|state|role|form_id)$/i;

const wordy = (control) => TEXT_CONTROLS.has(control.type) && (control.target || 'settings') === 'settings' && !NOT_WORDS.test(control.name) && control.name !== 'label' && !control.name.startsWith('__');
export const readPath = (settings, path) => path.reduce((at, key) => at?.[key], settings);

export function textFields(node, definition) {
    const fields = [];
    const collect = (controls, holder, path) => (controls || []).forEach((control) => {
        const value = holder?.[control.name];
        if (control.type === 'repeater' && Array.isArray(value)) value.forEach((item, index) => collect(control.fields, item, [...path, control.name, index]));
        else if (typeof value === 'string' && value && wordy(control)) fields.push({ id: node.id, path: [...path, control.name], value });
    });
    collect(definition?.controls, node.settings || {}, []);
    return fields.filter((field, index) => fields.findIndex((other) => other.path.join('.') === field.path.join('.')) === index);
}

const pattern = (query, matchCase) => new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), matchCase ? 'g' : 'gi');
// Tags and {{ dynamic values }} are kept whole.
const pieces = (value) => value.split(/(<[^>]*>|\{\{[^}]*\}\})/);
const isMarkup = (index) => index % 2 === 1;

export function countIn(value, query, matchCase = false) {
    if (!query) return 0;
    return pieces(value).reduce((sum, piece, index) => sum + (isMarkup(index) ? 0 : (piece.match(pattern(query, matchCase)) || []).length), 0);
}

// Replace every match, or only the nth one.
export function replaceIn(value, query, replacement, { matchCase = false, only = null } = {}) {
    if (!query) return value;
    let at = -1;
    return pieces(value).map((piece, index) => {
        if (isMarkup(index)) return piece;
        const safe = /<[a-z/][^>]*>/i.test(value) ? replacement.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') : replacement;
        return piece.replace(pattern(query, matchCase), (match) => { at += 1; return only === null || only === at ? safe : match; });
    }).join('');
}

// The settings patch that writes one field back, keeping the rest of a repeater as it was.
export function patchFor(settings, path, value) {
    const [name, ...rest] = path;
    if (!rest.length) return { [name]: value };
    const copy = structuredClone(settings[name]);
    const holder = rest.slice(0, -1).reduce((at, key) => at[key], copy);
    holder[rest.at(-1)] = value;
    return { [name]: copy };
}
