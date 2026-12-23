// Multi-library icon system. Material Symbols (font glyphs, the default and legacy format),
// Phosphor (fill-style SVG), and Lucide (stroke-style SVG). Icon values are stored as either a
// bare Material name ("star"), a prefixed string ("lucide:home" / "phosphor:house"), or an
// object ({ library, name }).
//
// The full Lucide (ISC) and Phosphor (MIT) icon sets are vendored into src/vendor/lucide and
// src/vendor/phosphor straight from their upstream packages and loaded with webpack
// require.context, so the builder ships every upstream icon and stays fully self-contained
// (no CDN, no runtime fetch). Material Symbols remain font glyphs.

// Parse an upstream SVG file into { viewBox, body } where body is the markup between the
// <svg> tags (paths inherit stroke/fill from the root attributes we re-create in renderIcon).
const parseSvg = (raw) => {
    const match = /<svg[^>]*viewBox="([^"]+)"[^>]*>([\s\S]*?)<\/svg>/.exec(raw || '');
    return match ? { viewBox: match[1], body: match[2].trim() } : null;
};

function loadSvgDirectory(context) {
    const map = {};
    context.keys().forEach((key) => {
        const name = key.replace(/^\.\//, '').replace(/\.svg$/, '');
        const parsed = parseSvg(context(key));
        if (parsed) map[name] = parsed;
    });
    return map;
}

// eslint-disable-next-line no-undef
const LUCIDE = loadSvgDirectory(require.context('../vendor/lucide', false, /\.svg$/));
// eslint-disable-next-line no-undef
const PHOSPHOR = loadSvgDirectory(require.context('../vendor/phosphor', false, /\.svg$/));

const MATERIAL_ICONS = ['star', 'home', 'favorite', 'person', 'settings', 'search', 'check', 'close', 'arrow_forward', 'play_arrow', 'mail', 'phone'];

const LIBRARIES = {
    material: { title: 'Material Symbols', viewBox: null, data: null },
    phosphor: { title: 'Phosphor', viewBox: '0 0 256 256', data: PHOSPHOR },
    lucide: { title: 'Lucide', viewBox: '0 0 24 24', data: LUCIDE },
};

export function libraryTitle(library) { return LIBRARIES[library]?.title || library; }

export function iconCount(library) {
    const meta = LIBRARIES[library] || {};
    return meta.data ? Object.keys(meta.data).length : MATERIAL_ICONS.length;
}

export function iconNames(library) {
    const meta = LIBRARIES[library] || {};
    return meta.data ? Object.keys(meta.data).sort() : MATERIAL_ICONS;
}

// Resolve a stored icon value into { library, name }. Bare strings are Material Symbols, whose
// names are snake_case ligatures ("arrow_forward"). A kebab-case bare name ("eye-off",
// "user-check") can never be one, so when it matches a vendored Lucide/Phosphor icon that is the
// author's real intent: it renders as inline SVG and needs no font, in the canvas and on published
// output alike. An explicit "lucide:"/"phosphor:" prefix always wins.
export function resolveIcon(value) {
    if (value && typeof value === 'object') return { library: value.library || 'material', name: value.name || '' };
    const string = String(value || '');
    const match = /^(lucide|phosphor):(.+)$/.exec(string);
    if (match) return { library: match[1], name: match[2] };
    if (string.includes('-')) {
        if (LUCIDE[string]) return { library: 'lucide', name: string };
        if (PHOSPHOR[string]) return { library: 'phosphor', name: string };
    }
    return { library: 'material', name: string };
}

// Search every library for a name or a keyword, so an author — or the Copilot — can find the real
// icon instead of inventing a name that renders as text. Returns fully-qualified, storable values.
export function searchIcons(query, limit = 24) {
    const needle = String(query || '').trim().toLowerCase();
    if (!needle) return [];
    const terms = needle.split(/[\s,_]+/).filter(Boolean);
    const score = (name) => {
        if (name === needle) return 0;
        if (name.startsWith(needle)) return 1;
        if (name.includes(needle)) return 2;
        return terms.every((term) => name.includes(term)) ? 3 : -1;
    };
    const hits = [];
    for (const library of ['material', 'lucide', 'phosphor']) {
        for (const name of iconNames(library)) {
            const rank = score(name.toLowerCase());
            if (rank >= 0) hits.push({ library, name, value: iconValue(library, name), rank: rank + (library === 'material' ? 0 : 0.5) });
        }
    }
    // Several words that no one icon has together ("sun lightbulb") are several ideas: answer each in turn.
    if (!hits.length && terms.length > 1) {
        const each = terms.map((term) => searchIcons(term, limit)), mixed = [];
        for (let i = 0; mixed.length < limit && each.some((list) => list[i]); i += 1) each.forEach((list) => { if (list[i] && !mixed.some((hit) => hit.value === list[i].value)) mixed.push(list[i]); });
        return mixed.slice(0, limit);
    }
    return hits.sort((a, b) => a.rank - b.rank || a.name.length - b.name.length || a.name.localeCompare(b.name)).slice(0, limit)
        .map(({ library, name, value, rank }) => ({ library, name, value, rank }));
}

// Store an icon selection as a compact, migration-safe value.
export function iconValue(library, name) {
    return library === 'material' ? name : `${library}:${name}`;
}

// Render an icon into a DOM element: Material = font glyph span, Phosphor/Lucide = inline SVG.
// Material ligatures only draw when the icon font loads; without it a published page shows the word
// ("star", "check"). The names elements actually use map onto the vendored Lucide set and render as
// inline SVG, which needs no font, inherits colour and sizes with the text.
const MATERIAL_TO_LUCIDE = {
    check: 'check', check_circle: 'circle-check', star_outline: 'star', star_border: 'star', done: 'check', star: 'star', star_half: 'star-half', grade: 'star',
    arrow_forward: 'arrow-right', arrow_back: 'arrow-left', arrow_upward: 'arrow-up', arrow_downward: 'arrow-down',
    chevron_left: 'chevron-left', chevron_right: 'chevron-right', expand_more: 'chevron-down', expand_less: 'chevron-up',
    close: 'x', add: 'plus', remove: 'minus', menu: 'menu', search: 'search', home: 'house', settings: 'settings',
    mail: 'mail', email: 'mail', alternate_email: 'at-sign', phone: 'phone', call: 'phone', location_on: 'map-pin', place: 'map-pin', public: 'globe',
    language: 'globe', auto_awesome: 'sparkles', favorite: 'heart', bolt: 'zap', flash_on: 'zap', shield: 'shield',
    security: 'shield-check', group: 'users', people: 'users', person: 'user', rocket_launch: 'rocket', lightbulb: 'lightbulb',
    calendar_today: 'calendar', event: 'calendar', schedule: 'clock', access_time: 'clock', download: 'download',
    open_in_new: 'external-link', link: 'link', info: 'info', warning: 'triangle-alert', error: 'circle-alert',
    play_arrow: 'play', pause: 'pause', format_quote: 'quote', chat: 'message-circle', send: 'send', lock: 'lock',
    trending_up: 'trending-up', insights: 'chart-line', bar_chart: 'chart-column', verified: 'badge-check',
    support_agent: 'headset', payments: 'credit-card', shopping_cart: 'shopping-cart', code: 'code', cloud: 'cloud',
    thumb_up: 'thumbs-up', edit: 'pencil', delete: 'trash-2', share: 'share-2', visibility: 'eye', bookmark: 'bookmark',
};

export function renderIcon(domDocument, value, className = '') {
    const resolved = resolveIcon(value);
    const lucideName = resolved.library === 'material' ? MATERIAL_TO_LUCIDE[resolved.name || 'star'] : null;
    const { library, name } = lucideName && LIBRARIES.lucide.data?.[lucideName] ? { library: 'lucide', name: lucideName } : resolved;
    if (library === 'material') {
        const span = domDocument.createElement('span');
        span.className = `material-symbols-rounded ${className}`.trim();
        span.textContent = name || 'star';
        return span;
    }
    const meta = LIBRARIES[library];
    const icon = meta?.data?.[name];
    const svg = domDocument.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', icon ? icon.viewBox : meta.viewBox);
    svg.setAttribute('class', `ink-icon-svg ${className}`.trim());
    svg.setAttribute('aria-hidden', 'true');
    if (library === 'phosphor') svg.setAttribute('fill', 'currentColor');
    else { svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '2'); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round'); }
    if (icon) svg.innerHTML = icon.body;
    return svg;
}
