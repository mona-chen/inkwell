import { customCodeAllowed } from './clientConfig.js';

// The element catalogue as authors meet it: which elements the Insert panel offers, under what
// name and group, in what order, and what a freshly inserted one says. Element files describe
// how an element renders; this file is the product decision about which of them belong in
// Inkwell. It runs once over the registry after every element file has registered.
//
//   retire  — still renders on pages that already use it, but is no longer offered to authors
//             or to the AI (`legacy`). For imports from other builders and their stand-ins.
//   hide    — real building blocks that should not be picked from a menu (parts of other
//             elements, imported HTML): kept for the AI and importers, out of the Insert panel.

export const CATEGORY_ORDER = ['Layout', 'Basic', 'Content', 'Interactive', 'Media', 'Forms', 'Dynamic', 'Effects'];

const RETIRE = [
    'div',          // a third box beside Frame and Container
    'text-editor',  // Elementor's rich-text widget; Paragraph and Heading edit inline
    'toggle',       // the same element as Accordion under another name
    'anchor',       // Elementor's Menu Anchor; any layer can carry an ID to link to
    'read-more',    // WordPress's "more" tag, meaningless on a page
];

const HIDE = [
    'inline-text', 'line-break', 'figure', 'picture', 'media-source', 'list-item', 'svg',
    'imported-element', 'tab-panel', 'site-part', 'plugin-widget',
];

const ENTRIES = {
    container: { category: 'Layout' },
    frame: { category: 'Layout' },
    heading: { category: 'Basic' },
    paragraph: { category: 'Basic', defaults: { text: 'Write something worth reading.' } },
    button: { category: 'Basic', defaults: { text: 'Get started' } },
    link: { category: 'Basic' },
    image: { category: 'Basic' },
    icon: { category: 'Basic' },
    vector: { category: 'Basic' },
    'unordered-list': { category: 'Basic', title: 'Bulleted list' },
    'ordered-list': { category: 'Basic', title: 'Numbered list' },
    divider: { category: 'Basic' },
    spacer: { category: 'Basic' },
    'icon-box': { category: 'Content', title: 'Feature' },
    'image-box': { category: 'Content', title: 'Image card' },
    'icon-list': { category: 'Content', title: 'Checklist' },
    counter: { category: 'Content', title: 'Number', defaults: { number: '24', suffix: '', title: 'Describe what this number counts' } },
    progress: { category: 'Content' },
    rating: { category: 'Content' },
    testimonial: { category: 'Content', defaults: { quote: 'Replace this with a real quote from someone who uses your product.', name: 'Customer name', role: 'Role, company' } },
    alert: { category: 'Content', title: 'Callout', defaults: { title: 'Good to know', message: 'Use a callout for one thing a reader must not miss.' } },
    tabs: { category: 'Interactive' },
    accordion: { category: 'Interactive', defaults: { items: [{ title: 'A question people ask before they buy', content: 'Answer it plainly, in two or three sentences.' }, { title: 'Another question worth answering here', content: 'Short answers are read; long ones are skipped.' }] } },
    'timeline-accordion': { category: 'Interactive', title: 'Timeline', defaults: { items: [{ eyebrow: 'Step 1', title: 'Where it started', content: 'Tell the story behind this milestone.' }, { eyebrow: 'Step 2', title: 'What changed', content: 'Explain what happened and why it mattered.' }, { eyebrow: 'Step 3', title: 'Where it is going', content: 'Say what comes next.' }] } },
    carousel: { category: 'Interactive' },
    gallery: { category: 'Media' },
    video: { category: 'Media' },
    audio: { category: 'Media' },
    map: { category: 'Media', title: 'Map', defaults: { query: '' } },
    'social-icons': { category: 'Media', title: 'Social links' },
    canvas: { category: 'Media' },
    html: { category: 'Media', title: 'Embed' },
    form: { category: 'Forms' },
    input: { category: 'Forms' },
    textarea: { category: 'Forms' },
    label: { category: 'Forms' },
    'convert-form': { category: 'Forms' },
    'query-loop': { category: 'Dynamic' },
    'post-content': { category: 'Dynamic' },
    shader: { category: 'Effects' },
};

// Definitions are frozen once registered, so curation builds each changed one anew and swaps it in
// (unregister + register keeps the registry's own validation and control merging).
export function curateCatalog(registry) {
    const patches = new Map();
    const patch = (type, change) => patches.set(type, { ...(patches.get(type) || {}), ...change });
    RETIRE.forEach((type) => patch(type, { legacy: true }));
    HIDE.forEach((type) => patch(type, { libraryHidden: true }));
    // An embed is custom code: on a site that may not save custom code it is neither offered nor
    // advertised to the AI, exactly like the Code tab.
    if (!customCodeAllowed()) patch('html', { legacy: true });
    Object.entries(ENTRIES).forEach(([type, entry]) => {
        const change = {};
        if (entry.category) change.category = entry.category;
        if (entry.title) change.title = entry.title;
        if (entry.defaults) change.defaultSettings = entry.defaults;
        patch(type, change);
    });
    patches.forEach((change, type) => {
        if (!registry.has(type)) return;
        const current = registry.get(type);
        const { defaultSettings, ...rest } = change;
        const next = { ...current, ...rest };
        if (defaultSettings) next.defaults = { ...(current.defaults || {}), settings: { ...(current.defaults?.settings || {}), ...defaultSettings } };
        registry.unregister(type);
        registry.register(next);
    });
    return registry;
}

export function categoryRank(category) {
    const index = CATEGORY_ORDER.indexOf(category);
    return index === -1 ? CATEGORY_ORDER.length : index;
}
