import { blend, contrast, parseColour } from './surfaceContext.js';
// Checks on the painted canvas for what makes a page look broken while its data is valid: words too
// faint for their background, a row of cards with a hole in it, copy with no air between its parts,
// and section headings that change size from one section to the next.
const TEXT = '.ink-el-heading, .ink-el-paragraph, .ink-el-link, .ink-el-button, .ink-el-counter-number, li';
// A page that opens with a hand-built hero and continues with ready-made sections reads as two designs.
// Questions and footers are furniture and may stay ready-made.
const FURNITURE = /ink-arch-(nav|faq|footer|contact)\b/;
export function stockAfterCustom(nodes = []) {
    const roots = nodes.filter((node) => !nodes.some((other) => (other.children || []).some((child) => child.id === node.id)));
    const classes = (node) => String(node.settings?.cssClasses || '');
    const custom = roots.filter((node) => node.type === 'frame' && !/ink-arch-/.test(classes(node)) && (node.children || []).length);
    const stock = roots.filter((node) => /ink-arch-/.test(classes(node)) && !FURNITURE.test(classes(node)));
    if (!custom.length || stock.length < 2) return [];
    return [{ severity: 'error', code: 'stock-sections', message: `${stock.length} ready-made sections follow a custom design, so the page falls flat after its opening. Rebuild each with append_tree in the same language as the hero: a different composition per section, large pictures, alternating surfaces. Then remove the ready-made one.`, elements: stock.map((node) => ({ id: node.id, section: node.settings?.role || '' })) }];
}
export function auditRendered(root, nodes = []) {
    if (!root) return [];
    const view = root.ownerDocument.defaultView, issues = [], byId = new Map(nodes.map((node) => [node.id, node]));
    const style = (el) => view.getComputedStyle(el), idOf = (el) => el.closest('[data-ink-element-id]')?.dataset.inkElementId;
    const words = (el) => el.textContent.trim().replace(/\s+/g, ' ').slice(0, 50);
    const seen = (el) => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && !el.closest('[data-ink-editor-only], .ink-editor-overlay'); };
    // Colours from the nearest opaque layer up; null when a picture or gradient makes it unknowable.
    const backdrop = (el) => {
        const layers = [];
        for (let at = el; at; at = at.parentElement) {
            const shader = byId.get(at.dataset?.inkElementId)?.settings?.shaderFill, cs = style(at);
            if (shader?.enabled) { const a = parseColour(shader.colorA), b = parseColour(shader.colorB); if (!a) return null; layers.push(b ? blend({ ...b, a: 0.35 }, a) : a); break; }
            if (cs.backgroundImage !== 'none') return null;
            const colour = parseColour(cs.backgroundColor);
            if (colour?.a) { layers.push(colour); if (colour.a >= 0.99) break; }
        }
        return layers.reverse().reduce((under, layer) => blend(layer, under), { r: 255, g: 255, b: 255, a: 1 });
    };
    const faint = [...root.querySelectorAll(TEXT)].filter((el) => seen(el) && words(el) && !el.querySelector('.ink-element')).map((el) => {
        const cs = style(el), ink = parseColour(cs.webkitTextFillColor || cs.color), under = backdrop(el);
        if (!ink || ink.a === 0 || !under) return null;
        const ratio = contrast(blend(ink, under), under), size = parseFloat(cs.fontSize);
        return ratio < (size >= 24 ? 3 : 4) ? { id: idOf(el), text: words(el), contrast: Number(ratio.toFixed(1)), color: cs.color, background: `rgb(${[under.r, under.g, under.b].map(Math.round).join(',')})` } : null;
    }).filter(Boolean);
    if (faint.length) issues.push({ severity: 'error', code: 'unreadable-text', message: `${faint.length} text layers are too close in colour to what is behind them. Set a light colour on dark surfaces and a dark one on light surfaces; a translucent bar takes the colour of the page under it.`, elements: faint.slice(0, 10) });

    const uneven = [...root.querySelectorAll('.ink-element')].filter((el) => style(el).display === 'grid' && seen(el)).map((el) => {
        const items = [...el.children].filter((child) => child.classList.contains('ink-element') && style(child).position !== 'absolute' && seen(child));
        const box = el.getBoundingClientRect(); if (items.length < 2 || box.width < 600) return null;
        const last = items[items.length - 1].getBoundingClientRect();
        const free = box.right - last.right; return free > box.width * 0.22 ? { id: idOf(el), items: items.length, emptyPixels: Math.round(free) } : null;
    }).filter(Boolean);
    if (uneven.length) issues.push({ severity: 'error', code: 'grid-hole', message: `${uneven.length} grids end with an empty column. Match the columns to the number of items, or let one item span more.`, elements: uneven.slice(0, 6) });

    const cramped = [...root.querySelectorAll('.ink-element')].filter((el) => seen(el)).map((el) => {
        const items = [...el.children].filter((child) => child.matches('.ink-el-heading, .ink-el-paragraph, .ink-el-button, .ink-el-icon-list') && seen(child) && style(child).position !== 'absolute');
        const tight = items.slice(1).filter((item, i) => { const above = items[i].getBoundingClientRect(), r = item.getBoundingClientRect(); const gap = r.top - above.bottom; return gap > -2 && gap < 4; }).length;
        return tight >= 2 ? { id: idOf(el), text: words(el) } : null;
    }).filter(Boolean);
    if (cramped.length) issues.push({ severity: 'error', code: 'cramped-copy', message: `${cramped.length} groups stack their heading, text and button with no space between them. Give the group a gap of 12-20px, and more before its button.`, elements: cramped.slice(0, 8) });

    const pictures = nodes.filter((node) => node.type === 'image' && !node.settings?.src && !node.settings?.__bind_src);
    if (pictures.length) issues.push({ severity: 'error', code: 'empty-picture', message: `${pictures.length} image layers have no picture, so visitors see grey boxes. Set each src with search_images or list_media, or remove the layer.`, elements: pictures.slice(0, 8).map((node) => ({ id: node.id, alt: node.settings?.alt || '' })) });

    issues.push(...stockAfterCustom(nodes));

    const h2 = [...root.querySelectorAll('h2')].filter(seen).map((el) => ({ id: idOf(el), text: words(el), size: Math.round(parseFloat(style(el).fontSize)) }));
    const sizes = h2.map((entry) => entry.size), low = Math.min(...sizes), high = Math.max(...sizes);
    if (h2.length > 2 && high / low > 1.5) issues.push({ severity: 'warning', code: 'uneven-headings', message: `Section headings run from ${low}px to ${high}px. Use one size for all of them; only the closing call to action may be larger.`, elements: h2.slice(0, 10) });
    return issues;
}
