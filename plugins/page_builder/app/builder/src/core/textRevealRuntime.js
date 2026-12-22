// Word, line and letter reveals for text layers. Text stays one plain, editable string in the
// document; only the live page (Preview and published output) splits it into spans, so inline
// editing on the canvas never meets the split markup. Driven by `data-ink-text-reveal`, which the
// renderer writes from a text layer's `textReveal` setting.
//
// Keep this string free of ERB-sensitive tokens: saved page HTML is later rendered as a template.
export const TEXT_REVEAL_MODES = ['words', 'lines', 'letters'];
export const TEXT_REVEAL_TRIGGERS = ['enter', 'load'];

export function normalizeTextReveal(settings = {}) {
    const by = String(settings.textReveal || '').toLowerCase();
    if (!TEXT_REVEAL_MODES.includes(by)) return null;
    const trigger = TEXT_REVEAL_TRIGGERS.includes(settings.textRevealTrigger) ? settings.textRevealTrigger : 'enter';
    const fallback = by === 'letters' ? 18 : by === 'lines' ? 110 : 45;
    const stagger = Math.max(0, Math.min(400, Math.round(Number(settings.textRevealStagger) || fallback)));
    const delay = Math.max(0, Math.min(5000, Math.round(Number(settings.textRevealDelay) || 0)));
    return { by, trigger, stagger, delay };
}

export const TEXT_REVEAL_RUNTIME = String.raw`(function () {
    if (window.__inkTextReveal) return;
    window.__inkTextReveal = true;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const designing = () => document.body.classList.contains('ink-builder-design');
    function wrap(text, cls) {
        const outer = document.createElement('span'); outer.className = 'ink-rv ' + cls;
        const inner = document.createElement('span'); inner.className = 'ink-rv-i'; inner.textContent = text;
        outer.appendChild(inner); return outer;
    }
    function split(element, by) {
        const units = [];
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
        nodes.forEach((node) => {
            const fragment = document.createDocumentFragment();
            node.textContent.split(/(\s+)/).forEach((part) => {
                if (!part) return;
                if (/^\s+$/.test(part)) { fragment.appendChild(document.createTextNode(part)); return; }
                if (by === 'letters') {
                    const word = document.createElement('span'); word.className = 'ink-rv-word';
                    Array.from(part).forEach((ch) => { const unit = wrap(ch, 'is-letter'); word.appendChild(unit); units.push(unit); });
                    fragment.appendChild(word);
                } else { const unit = wrap(part, 'is-word'); fragment.appendChild(unit); units.push(unit); }
            });
            node.parentNode.replaceChild(fragment, node);
        });
        element.__inkUnits = units;
        if (by === 'lines') numberLines(units);
        else units.forEach((unit, index) => unit.style.setProperty('--i', index));
    }
    // Lines depend on the width the text wraps at, so they are counted again after a resize.
    function numberLines(units) {
        let line = -1, top = null;
        units.forEach((unit) => { const y = Math.round(unit.offsetTop); if (y !== top) { top = y; line += 1; } unit.style.setProperty('--i', line); });
    }
    let resizeTimer = null;
    addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => document.querySelectorAll('[data-ink-text-reveal]').forEach((element) => {
            if (element.__inkReveal && element.__inkReveal.by === 'lines' && element.__inkUnits) numberLines(element.__inkUnits);
        }), 150);
    }, { passive: true });
    function prepare(element) {
        if (element.__inkReveal) return;
        let config; try { config = JSON.parse(element.getAttribute('data-ink-text-reveal')); } catch (error) { return; }
        if (!config || designing() || reduced.matches) return;
        element.__inkReveal = config;
        element.style.setProperty('--ink-rv-stagger', config.stagger + 'ms');
        element.style.setProperty('--ink-rv-delay', (config.delay || 0) + 'ms');
        split(element, config.by);
        element.classList.add('ink-rv-ready');
        if (config.trigger === 'load') requestAnimationFrame(() => requestAnimationFrame(() => element.classList.add('is-revealed')));
        else observer.observe(element);
    }
    const observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
        if (entry.isIntersecting) { entry.target.classList.add('is-revealed'); observer.unobserve(entry.target); }
    }), { threshold: 0.2, rootMargin: '0px 0px -8% 0px' });
    function scan() { document.querySelectorAll('[data-ink-text-reveal]').forEach(prepare); }
    new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan); else scan();
})();`;
