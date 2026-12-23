// What the section vocabulary needs to know about the surface it sits on. A dark band in a light page
// used to keep the page's dark text, because every `ink-arch-*` rule named the page's own colours.
// Now each painted layer works out readable text, muted, border and card colours for what is inside
// it, as `--ink-on-*`; the vocabulary reads those first and falls back to the page tokens.
export function parseColour(value, tokens = {}) {
    let raw = String(value ?? '').trim().toLowerCase();
    const token = raw.match(/^var\(--ink-t-([a-z-]+)/);
    if (token) raw = String({ bg: tokens.background, surface: tokens.surface, text: tokens.text, muted: tokens.muted, accent: tokens.accent, 'accent-contrast': tokens.accentContrast, border: tokens.border }[token[1]] || '').toLowerCase();
    const hex = raw.match(/^#([0-9a-f]{3,8})$/)?.[1];
    if (hex && [3, 4, 6, 8].includes(hex.length)) {
        const full = hex.length < 6 ? [...hex].map((c) => c + c).join('') : hex;
        const at = (i) => parseInt(full.slice(i, i + 2), 16);
        return { r: at(0), g: at(2), b: at(4), a: full.length === 8 ? at(6) / 255 : 1 };
    }
    const rgb = raw.match(/^rgba?\(([^)]+)\)$/)?.[1]?.split(/[\s,/]+/).filter(Boolean).map((part) => (part.endsWith('%') ? parseFloat(part) / 100 : parseFloat(part)));
    if (rgb && rgb.length >= 3 && rgb.every(Number.isFinite)) return { r: rgb[0], g: rgb[1], b: rgb[2], a: rgb[3] ?? 1 };
    const srgb = raw.match(/^color\(srgb ([^)]+)\)$/)?.[1]?.split(/[\s/]+/).filter(Boolean).map(parseFloat);
    if (srgb && srgb.length >= 3 && srgb.every(Number.isFinite)) return { r: srgb[0] * 255, g: srgb[1] * 255, b: srgb[2] * 255, a: srgb[3] ?? 1 };
    if (raw === 'white') return { r: 255, g: 255, b: 255, a: 1 };
    if (raw === 'black') return { r: 0, g: 0, b: 0, a: 1 };
    return null;
}
export const blend = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
const luminance = ({ r, g, b }) => { const [x, y, z] = [r, g, b].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * x + 0.7152 * y + 0.0722 * z; };
export const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const css = ({ r, g, b }, alpha = 1) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${alpha})`;

// The flat colour a layer paints behind its children, or null when it paints none (or only an image,
// whose brightness is unknown). A shader is judged by the colours that cover most of it.
export function surfaceOf(node, tokens, under) {
    const fill = node.settings?.shaderFill;
    if (fill?.enabled) {
        const a = parseColour(fill.colorA, tokens), b = parseColour(fill.colorB, tokens);
        if (a) return b ? blend({ ...b, a: 0.35 }, a) : a;
    }
    const base = node.styles?.desktop?.base || {};
    const painted = parseColour(base['background-color'], tokens) || parseColour(typeof base.background === 'object' ? base.background?.color : base.background, tokens);
    return painted && painted.a >= 0.5 ? blend(painted, under) : null;
}

export function surfaceCss(selector, node, surface, tokens) {
    const authored = node.styles?.desktop?.base?.color;
    const readable = (value) => { const c = parseColour(value, tokens); return c && contrast(c, surface) >= 4.5 ? c : null; };
    const text = readable(authored) || readable(tokens.text) || readable(tokens.background)
        || (contrast({ r: 255, g: 255, b: 255 }, surface) >= contrast({ r: 12, g: 14, b: 18 }, surface) ? { r: 255, g: 255, b: 255, a: 1 } : { r: 12, g: 14, b: 18, a: 1 });
    const own = readable(tokens.text) && !readable(authored);
    const muted = own && readable(tokens.muted) ? css(parseColour(tokens.muted, tokens)) : css(blend({ ...text, a: 0.74 }, surface));
    const inner = own
        ? `--ink-on-text:${css(text)};--ink-on-muted:${muted};--ink-on-border:var(--ink-t-border);--ink-on-surface:var(--ink-t-surface)`
        : `--ink-on-text:${css(text)};--ink-on-muted:${muted};--ink-on-border:${css(text, 0.18)};--ink-on-surface:${css(text, 0.06)}`;
    return `${authored ? '' : `${selector}{color:${css(text)}}`}${selector}>*{${inner}}`;
}
