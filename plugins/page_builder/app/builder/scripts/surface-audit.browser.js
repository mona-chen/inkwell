// The same eye for the rest of the editor: top bar, side panels, menus and dialogs. Finds anything
// overlapping, cut off, off screen, covered, unnamed or too small to hit. Run by surface-audit.mjs.
window.inkSurfaceAudit = function audit() {
    const found = []; const flag = (kind, detail) => found.push(`${kind} | ${String(detail).replace(/\s+/g, ' ').slice(0, 130)}`);
    const seen = (el) => { if (!el.getClientRects().length || el.closest('[hidden], [inert], [aria-hidden="true"]')) return false; for (let n = el; n; n = n.parentElement) { const s = getComputedStyle(n); if (s.visibility === 'hidden' || Number(s.opacity) === 0) return false; } return true; };
    // The part of an element that is really on show, after every scrolling parent has cropped it.
    const shown = (el) => { let r = el.getBoundingClientRect(); r = { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; for (let n = el.parentElement; n; n = n.parentElement) { const s = getComputedStyle(n); if (/(auto|scroll|hidden|clip)/.test(s.overflow)) { const b = n.getBoundingClientRect(); r = { left: Math.max(r.left, b.left), top: Math.max(r.top, b.top), right: Math.min(r.right, b.right), bottom: Math.min(r.bottom, b.bottom) }; } } return r; };
    const name = (el) => el.getAttribute('aria-label') || el.title || [...el.childNodes].map((n) => (n.matches?.('.material-symbols-rounded, svg') ? '' : n.textContent)).join(' ').trim() || el.placeholder || '';
    const where = (el) => `${name(el) || el.tagName} <${(el.closest('[class]')?.className?.baseVal ?? el.closest('[class]')?.className ?? '').toString().split(' ')[0]}>`;
    const items = [...document.querySelectorAll('button, a[href], input:not([type=hidden]):not([type=file]), select, textarea, [role=button], [role=tab], [role=menuitem]')].filter((el) => seen(el) && !el.closest('#SettingsContainer') && getComputedStyle(el).pointerEvents !== 'none');
    items.forEach((el) => {
        const full = el.getBoundingClientRect(), r = shown(el); const w = r.right - r.left, h = r.bottom - r.top; if (w < 1 || h < 1) return;
        if (!name(el) && !el.closest('label') && !(el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`))) flag('unnamed', `${el.tagName} ${el.className}`);
        if (full.left < -1 || full.right > innerWidth + 1) flag('off-screen', where(el));
        if (!el.matches('input, textarea') && (full.width < 16 || full.height < 16)) flag('tiny', `${where(el)} ${Math.round(full.width)}×${Math.round(full.height)}`);
        if (w > full.width * .9 && h > full.height * .9) { const top = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); if (top && !el.contains(top) && !top.contains(el) && !top.closest('label')?.contains(el) && !document.querySelector('[aria-modal="true"], dialog[open]')) flag('covered', `${where(el)} by ${where(top)}`); }
        const s = getComputedStyle(el); if (el.matches('button, a') && el.scrollWidth > el.clientWidth + 2 && s.overflow !== 'visible' && s.textOverflow !== 'ellipsis' && el.innerText?.trim()) flag('cut-text', where(el));
    });
    // Text that runs out of its box, or an ellipsis with no way to read the rest.
    [...document.querySelectorAll('span, strong, small, p, h1, h2, h3, label, kbd')].filter((el) => !el.children.length && el.textContent.trim() && !el.matches('.material-symbols-rounded') && !el.closest('#SettingsContainer, [title], .ink-v2-responsive-bar') && seen(el)).forEach((el) => {
        const s = getComputedStyle(el), r = shown(el); if (r.right - r.left < 1 || r.bottom - r.top < 1) return; if (s.display !== 'inline' && el.scrollWidth > el.clientWidth + 2 && s.overflow !== 'visible' && !el.closest('.ink-explorer')) flag('cut-text', where(el));
        const color = s.color.match(/[\d.]+/g).map(Number); let bg = null; for (let n = el; n && !bg; n = n.parentElement) { const b = getComputedStyle(n); if (b.backgroundImage !== 'none') return; const c = b.backgroundColor.match(/[\d.]+/g)?.map(Number); if (c && (c[3] ?? 1) === 1) bg = c; }
        if (!bg || el.closest('[disabled], [aria-disabled="true"]')) return; const lum = (c) => { const v = c.slice(0, 3).map((x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
        const a = color[3] ?? 1; const mixed = color.slice(0, 3).map((v, i) => v * a + bg[i] * (1 - a)); const [hi, lo] = [lum(mixed), lum(bg)].sort((x, y) => y - x); const ratio = (hi + .05) / (lo + .05); if (ratio < 3) flag('faint-text', `${el.textContent.trim().slice(0, 40)} ${ratio.toFixed(1)}:1 <${el.className || el.parentElement.className}>`);
    });
    // The workspace itself never scrolls: if it has, the bars that float over the canvas went with it.
    document.querySelectorAll('html, body, .ink-editor-workspace, .ink-editor-design, .ink-canvas-stage').forEach((el) => { if (el.scrollTop || el.scrollLeft) flag('scrolled-away', `${el.className || el.tagName} by ${Math.round(el.scrollTop)}px`); });
    return [...new Set(found)];
};
