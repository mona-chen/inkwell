// Page transitions, the way Framer sites move between pages: when a visitor follows a link to
// another page of the site, the old page leaves and the new one arrives with an effect, and layers
// that share a name on both pages (a card's picture and the next page's hero) morph from one into
// the other.
//
// Built on the browser's cross-document View Transitions (`@view-transition { navigation: auto }`).
// No script and no single-page router: the published pages stay plain HTML, every link still
// works, and browsers without support simply navigate as before. Both pages must opt in, so the
// setting belongs on every page of a site (the AI sets it on each page it builds). Visitors who
// ask for less motion get none.

export const PAGE_TRANSITIONS = [
    { value: 'none', label: 'None' },
    { value: 'fade', label: 'Fade' },
    { value: 'rise', label: 'Rise' },
    { value: 'slide', label: 'Slide' },
    { value: 'scale', label: 'Zoom' },
    { value: 'wipe', label: 'Wipe' },
    { value: 'blur', label: 'Blur' },
];

const EFFECTS = new Set(PAGE_TRANSITIONS.map((entry) => entry.value));
const EASE = 'cubic-bezier(.22,1,.36,1)';

// { effect, duration } with a known effect and a duration between 150 and 1500 ms. Anything else
// (a bare string, a missing duration) is read leniently so authored and AI-made values both work.
export function normalizePageTransition(value) {
    const source = typeof value === 'string' ? { effect: value } : (value && typeof value === 'object' ? value : {});
    const effect = EFFECTS.has(String(source.effect)) ? String(source.effect) : 'none';
    const raw = Number(source.duration);
    const duration = Number.isFinite(raw) && raw > 0 ? Math.min(1500, Math.max(150, Math.round(raw))) : 450;
    return { effect, duration };
}

// The keyframes for the page leaving (old) and arriving (new).
const KEYFRAMES = {
    fade: ['from{opacity:1}to{opacity:0}', 'from{opacity:0}to{opacity:1}'],
    rise: ['from{opacity:1;transform:none}to{opacity:0;transform:translateY(-24px)}', 'from{opacity:0;transform:translateY(48px)}to{opacity:1;transform:none}'],
    slide: ['from{opacity:1;transform:none}to{opacity:0;transform:translateX(-12%)}', 'from{opacity:0;transform:translateX(12%)}to{opacity:1;transform:none}'],
    scale: ['from{opacity:1;transform:none}to{opacity:0;transform:scale(.96)}', 'from{opacity:0;transform:scale(1.04)}to{opacity:1;transform:none}'],
    // The new page draws upward over the old one, which stays put underneath.
    wipe: [null, 'from{clip-path:inset(100% 0 0 0)}to{clip-path:inset(0 0 0 0)}'],
    blur: ['from{opacity:1;filter:none}to{opacity:0;filter:blur(12px)}', 'from{opacity:0;filter:blur(12px)}to{opacity:1;filter:none}'],
};

export function pageTransitionCss(settings = {}) {
    const { effect, duration } = normalizePageTransition(settings.pageTransition);
    if (effect === 'none') return '';
    const [leave, arrive] = KEYFRAMES[effect];
    const timing = `${duration}ms ${EASE} both`;
    let css = '@view-transition{navigation:auto}';
    css += `::view-transition-group(*){animation-duration:${duration}ms;animation-timing-function:${EASE}}`;
    if (leave) css += `@keyframes ink-page-leave{${leave}}::view-transition-old(root){animation:ink-page-leave ${timing}}`;
    else css += '::view-transition-old(root){animation:none}';
    css += `@keyframes ink-page-arrive{${arrive}}::view-transition-new(root){animation:ink-page-arrive ${timing}}`;
    css += '@media(prefers-reduced-motion:reduce){::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation:none!important}}';
    return css;
}

// A shared name pairs a layer on this page with the layer of the same name on the next page. It
// must be a CSS identifier, and unique on its page (the browser skips the morph when it is not).
export function sharedTransitionName(value) {
    const name = String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
    if (!name || name === 'none' || name === 'auto' || name === 'root') return '';
    return /^[a-z_]/.test(name) ? name : `x-${name}`;
}
