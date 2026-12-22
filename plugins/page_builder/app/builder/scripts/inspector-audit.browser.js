// Runs inside an open builder page (see inspector-audit.mjs). For each element type it opens the
// properties panel with every property showing, then reports what a careful person would notice:
// things on top of each other, cut-off words, blank boxes, unlabelled buttons, values that
// disagree with the page, and controls that change nothing.
window.inkInspectorAudit = async function audit({ types, behaviour = true }) {
    const { runtime } = window.builder; const panel = runtime.settingsPanel; const host = document.querySelector('#SettingsContainer');
    const issues = []; const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
    const flag = (type, control, kind, detail) => issues.push({ type, control, kind, detail: String(detail).slice(0, 140) });
    const seen = (element) => { if (!element.getClientRects().length) return false; const style = getComputedStyle(element); return style.visibility !== 'hidden'; };
    const INTERACTIVE = 'button, input, select, textarea, summary, a[href], [contenteditable="true"]';
    const name = (element) => (element.getAttribute('aria-label') || element.title || element.textContent.trim() || element.placeholder || element.className || element.tagName).slice(0, 40);
    const measure = document.createElement('canvas').getContext('2d');
    const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
    const revealAll = (node) => {
        const definition = runtime.elements.get(node.type);
        panel.pinnedControls.set(node.id, new Set([...panel.inspectorSections(node, definition).flatMap((section) => section.entries.map((entry) => entry.control.name))]));
        panel.render({ preserveScroll: false, restoreFocus: false });
        host.querySelectorAll('details').forEach((item) => { item.open = true; });
        host.querySelectorAll('details').forEach((item) => { item.open = true; });
        host.querySelectorAll('.ink-v2-typography').forEach((item) => item.classList.add('is-open'));
    };
    const inspect = (type) => {
        const box = host.getBoundingClientRect(); const rows = [...host.querySelectorAll('.ink-v2-control')].filter((row) => !row.querySelector('.ink-v2-control') && seen(row));
        rows.push(...host.querySelectorAll('.ink-inspector-identity, summary'));
        rows.forEach((row) => {
            const control = row.dataset?.inkControl || row.className; const label = row.querySelector(':scope > label, :scope > .ink-v2-control-label');
            const usable = [...row.querySelectorAll(INTERACTIVE)].filter((item) => seen(item) && getComputedStyle(item).pointerEvents !== 'none');
            if (row.dataset?.inkControl && !label?.textContent.trim() && !['ink-v2-control-divider', 'ink-v2-control-heading', 'ink-v2-control-group'].some((c) => row.classList.contains(c)) && usable.length && !/^-(positioning|resizing|alignment-gap)$/.test(control) && !row.classList.contains('is-typography')) flag(type, control, 'no-label', usable.map(name).join(', '));
            const labelRect = label && seen(label) ? (() => { const range = document.createRange(); range.selectNodeContents(label); const texts = [...label.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()); if (!texts.length) return null; range.setStart(texts[0], 0); range.setEnd(texts.at(-1), texts.at(-1).length); return range.getBoundingClientRect(); })() : null;
            const toggle = row.querySelector('.ink-v2-switch'); if (toggle && label && row.contains(toggle) && toggle.parentElement === row && toggle.getBoundingClientRect().top > label.getBoundingClientRect().bottom) flag(type, control, 'switch-dropped', label.textContent);
            usable.forEach((item, index) => {
                const rect = item.getBoundingClientRect(); const style = getComputedStyle(item);
                if (rect.right > box.right + 1 || rect.left < box.left - 1) flag(type, control, 'outside-panel', name(item));
                if (labelRect && !label.contains(item) && hit(labelRect, rect)) flag(type, control, 'covers-label', `${label.textContent.trim().slice(0, 30)} / ${name(item)}`);
                usable.slice(index + 1).forEach((other) => {
                    if (item.contains(other) || other.contains(item)) return; const second = other.getBoundingClientRect();
                    if (hit(rect, second) && item.type !== 'color' && other.type !== 'color' && item.type !== 'file' && other.type !== 'file') flag(type, control, 'overlap', `${name(item)} × ${name(other)}`);
                });
                if (item.matches('select')) {
                    [...item.options].filter((option) => /^(is-|[a-z]+-[a-z]+)/.test(option.textContent) && !item.matches('.ink-v2-unit')).slice(0, 1).forEach((option) => flag(type, control, 'raw-option', option.textContent));
                    const text = item.selectedOptions[0]?.textContent ?? ''; if (!text.trim()) flag(type, control, 'blank-select', name(item));
                    measure.font = style.font; const room = rect.width - parseFloat(style.borderLeftWidth) * 2 - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
                    if (text && measure.measureText(text).width > room) flag(type, control, 'cut-text', `select "${text}"`);
                }
                if (item.matches('button')) {
                    if (!item.textContent.trim() && !item.querySelector('svg, img, i, span') && style.backgroundImage === 'none') flag(type, control, 'empty-button', name(item));
                    if (!(item.getAttribute('aria-label') || item.title || item.textContent.trim())) flag(type, control, 'unnamed-button', item.className);
                    if (item.scrollWidth > item.clientWidth + 2 && style.overflow !== 'visible' && item.textContent.trim()) flag(type, control, 'cut-text', `button "${item.textContent.trim().slice(0, 40)}"`);
                    if (rect.width < 11 || rect.height < 14) flag(type, control, 'tiny-target', `${name(item)} ${Math.round(rect.width)}×${Math.round(rect.height)}`);
                }
                if (/\d\.\d{3,}/.test(`${item.value || ''} ${item.placeholder || ''}`)) flag(type, control, 'raw-number', item.value || item.placeholder);
                if (item.matches('input:not([type=checkbox]):not([type=range]):not([type=color]):not([type=hidden]):not([type=radio])') && item.value) {
                    measure.font = style.font; const room = rect.width - parseFloat(style.borderLeftWidth) * 2 - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
                    if (/^[-\d.]+[a-z%]*$/.test(item.value) && measure.measureText(item.value).width > room + 1) flag(type, control, 'cut-text', `input "${item.value}" in ${Math.round(room)}px`);
                }
            });
            [...row.querySelectorAll('label, span, strong, small')].filter(seen).forEach((item) => {
                if (item.children.length || !item.textContent.trim()) return; const text = item.textContent.trim();
                if (item.scrollWidth > item.clientWidth + 2 && getComputedStyle(item).display !== 'inline' && getComputedStyle(item).overflow !== 'visible') flag(type, control, 'cut-text', `label "${text}"`);
                if (/^[a-z]+([-_][a-z]+)+$|^[a-z]+[A-Z][a-z]+/.test(text)) flag(type, control, 'raw-name', text);
            });
        });
        host.querySelectorAll('.ink-v2-control-section').forEach((section) => {
            const names = new Map(); [...section.querySelectorAll('.ink-v2-control')].filter((row) => !row.parentElement.closest('.ink-v2-control')).forEach((row) => {
                const text = row.querySelector(':scope > label, :scope > .ink-v2-control-label')?.firstChild?.textContent?.trim(); if (!text) return;
                if (names.has(text)) flag(type, row.dataset.inkControl, 'same-label', `"${text}" also names ${names.get(text)}`); names.set(text, row.dataset.inkControl);
            });
        });
    };
    // Change a control the way a person would, and see whether the page notices.
    const page = (id) => { const element = runtime.canvas.instances.get(id)?.element; return `${element?.outerHTML || ''}${[...window.builder.iframeDoc.querySelectorAll('style')].map((style) => style.textContent).join('')}`; };
    const poke = async (type, id, control) => {
        const row = [...host.querySelectorAll('.ink-v2-control')].find((item) => item.dataset.inkControl === control); if (!row) return;
        const field = [...row.querySelectorAll('select, input[type=checkbox], input[type=number], input[type=text], input[type=url], input:not([type]), textarea, [role=radio], .ink-v2-choose button')].find((item) => seen(item) && !item.disabled && !item.closest('[hidden]'));
        if (!field || row.querySelector('.ink-v2-data-binding, .ink-v2-code') && /payload|^-bind/.test(control)) return; // needs a second choice, or valid JSON
        const before = JSON.stringify(runtime.document.data), shownBefore = page(id);
        if (field.matches('select')) { const next = [...field.options].reverse().find((option) => option.value && option.value !== field.value && !option.disabled); if (!next) return; field.value = next.value; field.dispatchEvent(new Event('change', { bubbles: true })); }
        else if (field.matches('[type=checkbox]')) field.click();
        else if (field.matches('button')) { const next = [...field.parentElement.children].reverse().find((item) => item.matches('button') && !/is-active/.test(item.className) && item.getAttribute('aria-checked') !== 'true'); if (!next) return; next.click(); }
        else { const link = field.type === 'url'; const numeric = field.type === 'number' || field.inputMode === 'decimal' || /^-?[\d.]+$/.test(field.value || field.placeholder); field.focus({ preventScroll: true }); field.value = numeric ? '7' : link ? 'https://example.com/audit' : 'audit'; field.dispatchEvent(new Event('input', { bubbles: true })); field.dispatchEvent(new Event('change', { bubbles: true })); }
        await settle();
        const stored = JSON.stringify(runtime.document.data) !== before;
        if (!stored) flag(type, control, 'does-not-save', name(field)); else if (page(id) === shownBefore) flag(type, control, 'no-effect', name(field));
        // One edit is one undo.
        if (stored) { runtime.history.undo(); if (JSON.stringify(runtime.document.data) !== before) flag(type, control, 'undo-incomplete', name(field)); }
    };
    // An empty page draws quickly, and shared controls need proving on a few elements, not eighty.
    [...runtime.document.data.children].forEach((child) => runtime.document.remove(child.id)); runtime.canvas.render?.(); const proven = window.__inkProven ||= new Set();
    for (const type of types) {
        if (['post-content', 'query-loop'].includes(type)) continue; // only on templates
        let node = null;
        try {
            runtime.selection.clear(); node = runtime.insert(type, { parentId: null, index: 0 }); if (!node) { flag(type, '', 'cannot-insert', ''); continue; }
            runtime.selection.select(node.id); await settle(); revealAll(node); await settle(); inspect(type);
            if (behaviour) for (const control of [...new Set([...host.querySelectorAll('.ink-v2-control')].map((row) => row.dataset.inkControl).filter(Boolean))]) {
                const shared = [...(panel.sectionControls?.values() || [])].flat().find((item) => String(item.name).replace(/[^a-z0-9-]+/gi, '-') === control); const once = shared && shared.tab !== 'content' ? `${control}|${shared.type}` : `${type}|${control}`;
                if (proven.has(once)) continue; proven.add(once);
                try { revealAll(runtime.document.get(node.id)); await poke(type, node.id, control); } catch (error) { flag(type, control, 'error', error.message); if (runtime.history.transaction) runtime.history.rollback(); }
                if (runtime.selection.selectedId !== node.id) runtime.selection.select(node.id);
            }
        } catch (error) { flag(type, '', 'error', error.stack || error.message); }
        try { if (node && runtime.document.get(node.id)) runtime.remove(node.id); } catch (_) { /* reported above */ }
    }
    return issues;
};
