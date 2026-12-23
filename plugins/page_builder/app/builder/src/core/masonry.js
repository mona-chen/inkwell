// Masonry: layers of different heights packed into columns, in plain CSS, so a published page needs
// no script. It is stored as display: "masonry" with a column count. Phones get one column unless
// the author chose otherwise there.
const DEVICES = ['desktop', 'tablet', 'mobile'];

export function masonryPlan(styles = {}) {
    let display = '', columns = 3, gap = null;
    return DEVICES.map((device) => {
        const base = styles[device]?.base || {};
        if (base.display) display = base.display;
        if (base.gap !== undefined && base.gap !== '') gap = base.gap;
        const chosen = Number(base['masonry-columns']?.size ?? base['masonry-columns']);
        if (chosen > 0) columns = Math.min(12, Math.round(chosen)); else if (device === 'mobile') columns = 1;
        return { device, active: display === 'masonry', columns, gap };
    });
}

// Each size gets rules for its own range only, so turning masonry off on phones leaves nothing behind.
export function masonryRules(selector, styles, breakpoints, cssValue) {
    return masonryPlan(styles).filter((entry) => entry.active).map(({ device, columns, gap }) => {
        const space = gap == null ? '0px' : String(cssValue(gap)).split(' ')[0];
        const rules = `${selector}{display:block;column-count:${columns}}${selector}>.ink-element{break-inside:avoid;margin-top:0;margin-bottom:${space}}`;
        const range = { desktop: `(min-width:${breakpoints.tablet + 1}px)`, tablet: `(min-width:${breakpoints.mobile + 1}px) and (max-width:${breakpoints.tablet}px)`, mobile: `(max-width:${breakpoints.mobile}px)` }[device];
        return `@media ${range}{${rules}}`;
    }).join('');
}
