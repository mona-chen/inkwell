// What an image slot shows before the author picks a picture. A real <img> with a neutral,
// self-contained SVG keeps every image control (radius, fit, aspect, width) working and gives the
// slot its intended proportions, where an empty `src` drew a broken-image icon or collapsed to 0px.
const svg = (width, height, body) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="#eef0f3"/>${body}</svg>`)}`;

const glyph = (cx, cy, s) => `<g transform="translate(${cx - 12 * s} ${cy - 12 * s}) scale(${s})" fill="none" stroke="#a3a9b3" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/></g>`;

export const IMAGE_PLACEHOLDER = svg(640, 420, glyph(320, 210, 2));
export const SQUARE_PLACEHOLDER = svg(600, 600, glyph(300, 300, 2.5));

export function avatarPlaceholder(name) {
    const initials = String(name || '').trim().split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase() || '·';
    return `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" rx="48" fill="#e4e7ec"/><text x="48" y="58" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="32" font-weight="600" fill="#667085">${initials.replace(/[<&>]/g, '')}</text></svg>`)}`;
}

// Fill an <img> with the author's picture, or the placeholder (and mark it, so the canvas and the
// published page can treat it as an empty slot).
export function setImageSource(image, src, placeholder = IMAGE_PLACEHOLDER) {
    if (src) { image.src = src; return image; }
    image.src = placeholder;
    image.classList.add('is-placeholder');
    image.dataset.inkPlaceholder = '';
    return image;
}
