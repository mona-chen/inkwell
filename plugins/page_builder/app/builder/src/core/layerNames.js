// What a layer is called in the Layers tree, the breadcrumb and the panel header. Framer names a
// layer by what it is ("Hero", "Card", "Row"), never by its implementation ("Container"), so an
// author can find their way around a composed page without opening every node.
const ROLE_NAMES = {
    hero: 'Hero', nav: 'Navigation', features: 'Features', testimonials: 'Testimonials', pricing: 'Pricing',
    faq: 'FAQ', cta: 'Call to action', footer: 'Footer', blog: 'Blog', contact: 'Contact', stats: 'Stats',
    team: 'Team', gallery: 'Gallery', logos: 'Logos',
};
const CLASS_NAMES = {
    shell: 'Content', split: 'Split', stack: 'Stack', row: 'Row', grid: 'Grid', 'grid--4': 'Grid', card: 'Card',
    'nav-links': 'Links', 'faq-list': 'Questions', stats: 'Stats', stat: 'Stat', price: 'Plan', plans: 'Plans',
    'price-toggle': 'Billing switch', quote: 'Quote', person: 'Person', links: 'Links', columns: 'Columns',
    media: 'Media', eyebrow: 'Eyebrow', lede: 'Lede', title: 'Title', subtitle: 'Subtitle', body: 'Body', button: 'Button',
};
const TEXT_TYPES = new Set(['heading', 'paragraph', 'text', 'button', 'link', 'rich-text']);
const SKIP_CLASSES = new Set(['section']);

const plainText = (value) => String(value || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const titleCase = (value) => value.replace(/-+/g, ' ').replace(/^\w/, (letter) => letter.toUpperCase());

function archetypeName(node) {
    const classes = String(node.settings?.cssClasses || '').split(/\s+/)
        .map((name) => name.match(/^ink-arch-([a-z][a-z0-9-]*)$/)?.[1])
        .filter((name) => name && !SKIP_CLASSES.has(name) && !/^\d|^[a-z0-9]{8,}$/.test(name) && !/-\d+$/.test(name));
    for (const name of classes) {
        if (CLASS_NAMES[name]) return CLASS_NAMES[name];
        if (ROLE_NAMES[name]) return ROLE_NAMES[name];
    }
    const modifier = classes.find((name) => !name.includes('--'));
    return modifier ? titleCase(modifier) : '';
}

function layoutName(node) {
    const base = node.styles?.desktop?.base || {};
    if (base.display === 'grid') return 'Grid';
    if (base.display === 'masonry') return 'Masonry';
    if (base.display === 'flex') return base['flex-direction'] === 'row' ? 'Row' : 'Stack';
    return '';
}

export function layerName(node, definition) {
    const settings = node?.settings || {};
    if (settings.label) return settings.label;
    const imported = settings.importedAttributes?.['data-framer-name'];
    if (imported) return imported;
    if (TEXT_TYPES.has(node.type)) {
        const text = plainText(settings.text || settings.title);
        if (text) return text.length > 40 ? `${text.slice(0, 40)}…` : text;
    }
    if (settings.role && ROLE_NAMES[settings.role]) return ROLE_NAMES[settings.role];
    const fromClass = archetypeName(node);
    if (fromClass) return fromClass;
    if (['container', 'frame', 'div'].includes(node.type)) return layoutName(node) || definition?.title || 'Frame';
    return definition?.title || node.type;
}
