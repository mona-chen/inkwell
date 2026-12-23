import { normalizeStateList } from './states.js';
// Reusable components, the way Framer and Figma have them: turn a layer into a component, place
// copies of it anywhere on the page, and push a design change to every copy at once. Each copy
// keeps its own words, pictures and links (its overrides) when the shared design changes.
//
// A component's main design lives in the page settings (`settings.components[id].tree`). Copies are
// ordinary layers in the document, so they render, export and publish like everything else: the
// root of a copy carries `settings.componentId`, and every layer in it a stable `componentKey` that
// lines the copy up with the main design.

// Settings that hold a copy's content rather than its design. These survive a push.
export const CONTENT_FIELDS = ['text', 'title', 'description', 'src', 'image', 'alt', 'url', 'link', 'label', 'avatar', 'name', 'role', 'number', 'prefix', 'suffix', 'caption', 'quote', 'items', 'images', 'icon', 'poster', 'html', 'placeholder', 'value'];

const shortKey = () => Math.random().toString(36).slice(2, 10);
const walk = (node, visit) => { visit(node); (node.children || []).forEach((child) => walk(child, visit)); };

export function componentRootOf(document, id) {
    return [...document.pathTo(id)].reverse().find((node) => node.settings?.componentId) || null;
}

export function listComponents(settings = {}) {
    return Object.values(settings.components || {}).filter((entry) => entry && entry.tree);
}

// The main design is a copy with its content kept (the first copy's words become the defaults for
// new copies) and its ids dropped: ids belong to placed layers, keys to the design.
export function designFrom(root) {
    const strip = (node) => {
        const { id, ...rest } = structuredClone(node);
        return { ...rest, ...(node.children ? { children: node.children.map(strip) } : {}) };
    };
    return strip(root);
}

// Key every layer of a subtree that has no key yet. Returns the keyed clone.
export function keyed(root) {
    const copy = structuredClone(root);
    walk(copy, (node) => { node.settings = { ...(node.settings || {}) }; if (!node.settings.componentKey) node.settings.componentKey = shortKey(); });
    return copy;
}

// Build a placed copy from the main design. With `previous` (an existing copy), layers whose key
// matches keep their id and their content, so selection, comments and overrides survive.
export function instantiate(design, componentId, previous = null, version = null) {
    const before = new Map();
    if (previous) walk(previous, (node) => { if (node.settings?.componentKey) before.set(node.settings.componentKey, node); });
    const build = (node, isRoot) => {
        const old = before.get(node.settings?.componentKey);
        const settings = { ...structuredClone(node.settings || {}) };
        if (old) CONTENT_FIELDS.forEach((field) => { if (field in (old.settings || {})) settings[field] = structuredClone(old.settings[field]); });
        if (isRoot) settings.componentId = componentId; else delete settings.componentId;
        if (isRoot && version) settings.componentVersion = version; else if (!isRoot) delete settings.componentVersion;
        if (isRoot && old?.settings?.label) settings.label = old.settings.label;
        // Which variant a copy shows is the copy's choice, like its text: a push keeps it.
        if (isRoot && old?.settings?.state && normalizeStateList(settings.stateNames).includes(old.settings.state)) settings.state = old.settings.state;
        return {
            ...structuredClone(node), id: old?.id || crypto.randomUUID(), settings,
            ...(node.children ? { children: node.children.map((child) => build(child, false)) } : {}),
        };
    };
    return build(design, true);
}

export function detached(root) {
    const copy = structuredClone(root);
    walk(copy, (node) => { if (node.settings) { delete node.settings.componentId; delete node.settings.componentKey; } });
    return copy;
}

export function instancesOf(document, componentId) {
    const found = [];
    const visit = (nodes) => nodes.forEach((node) => { if (node.settings?.componentId === componentId) found.push(node); else visit(node.children || []); });
    visit(document.data.children);
    return found;
}

// ---- Site library -------------------------------------------------------------------------------
// The site keeps one main design per component (PageBuilder::SiteComponents). A page brings its
// copies up to date when it opens, and sends a design to the site whenever one is created or pushed.

export function siteComponentsFromHost() {
    if (typeof window === 'undefined') return [];
    const list = window.inkBuilderSiteComponents;
    return Array.isArray(list) ? list.filter((entry) => entry && typeof entry.id === 'string' && entry.tree && typeof entry.tree === 'object') : [];
}

// Bring a page in line with the site library. Mutates `data` (the document's raw store) and returns
// the ids of placed components the site does not know yet, so the caller can upload them.
export function syncWithSite(data, siteComponents) {
    const settings = data.settings || (data.settings = {});
    const local = { ...(settings.components || {}) };
    const site = new Map(siteComponents.map((entry) => [entry.id, entry]));
    site.forEach((entry, id) => {
        const mine = local[id];
        if (!mine || Number(mine.version || 0) < Number(entry.version || 0)) local[id] = { id, name: entry.name, tree: entry.tree, version: entry.version };
    });
    settings.components = local;
    const visit = (nodes) => nodes.forEach((node, index) => {
        const id = node.settings?.componentId;
        const entry = id && site.get(id);
        if (entry && Number(node.settings.componentVersion || 0) < Number(entry.version || 0)) {
            nodes[index] = instantiate(entry.tree, id, node, entry.version);
            return;
        }
        visit(node.children || []);
    });
    visit(data.children || []);
    // A design the site no longer has, and this page places no copy of, was deleted from another
    // page or came along with a template: sharing it again would bring it back for the whole site.
    const placed = new Set();
    const note = (nodes) => nodes.forEach((node) => { if (node.settings?.componentId) placed.add(node.settings.componentId); note(node.children || []); });
    note(data.children || []);
    Object.keys(local).forEach((id) => { if (!site.has(id) && !placed.has(id)) delete local[id]; });
    return Object.keys(local).filter((id) => !site.has(id));
}

const csrfToken = () => (typeof document === 'undefined' ? null : document.querySelector('meta[name="csrf-token"]')?.content);

export async function saveSiteComponent(entry, fetchImpl = (typeof fetch === 'undefined' ? null : fetch)) {
    if (!fetchImpl) return null;
    const response = await fetchImpl(`/builder/components/${encodeURIComponent(entry.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken() || '' },
        body: JSON.stringify({ name: entry.name, tree: entry.tree }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `Could not save the component (${response.status}).`);
    return body.component;
}
