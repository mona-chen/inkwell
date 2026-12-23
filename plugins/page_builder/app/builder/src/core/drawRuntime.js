// Shapes whose stroke draws itself: on load, when they come into view, or with the scroll. The page
// shows the finished shape without this script and for people who ask for less motion.
//
// Keep this string free of ERB-sensitive tokens: saved page HTML is later rendered as a template.
export const DRAW_TRIGGERS = ['enter', 'scroll', 'load'];
export function normalizeDraw(settings = {}) {
    if (!DRAW_TRIGGERS.includes(settings.drawLine)) return null;
    return { on: settings.drawLine, time: Math.max(100, Math.min(10000, Math.round(Number(settings.drawTime) || 1400))) };
}

export const DRAW_RUNTIME = String.raw`(function () {
    if (window.__inkDraw) return;
    window.__inkDraw = true;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const scrolled = [];
    // The stroke keeps its thickness when a shape is stretched, so its length is measured as drawn.
    function measure(svg, path) {
        const box = svg.viewBox.baseVal, sx = svg.clientWidth / (box.width || 1), sy = svg.clientHeight / (box.height || 1);
        const total = path.getTotalLength(); let length = 0, last = path.getPointAtLength(0);
        for (let i = 1; i <= 120; i += 1) { const next = path.getPointAtLength(total * i / 120); length += Math.hypot((next.x - last.x) * sx, (next.y - last.y) * sy); last = next; }
        return Math.ceil(length * 1.02) + 2;
    }
    function show(path, length, amount) {
        path.style.strokeDasharray = length + 'px ' + length + 'px';
        path.style.strokeDashoffset = length * (1 - amount) + 'px';
        path.style.fillOpacity = Math.max(0, Math.min(1, (amount - .75) * 4));
    }
    function finish(path) { path.style.strokeDasharray = path.style.strokeDashoffset = path.style.fillOpacity = path.style.transition = ''; }
    function play(item) {
        const time = item.config.time;
        item.path.getBoundingClientRect();
        item.path.style.transition = 'stroke-dashoffset ' + time + 'ms cubic-bezier(.65,0,.35,1), fill-opacity ' + Math.min(600, time / 2) + 'ms ease ' + time * .7 + 'ms';
        requestAnimationFrame(() => show(item.path, item.length, 1));
        setTimeout(() => finish(item.path), time * 1.3 + 200);
    }
    const observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target); play(entry.target.__inkDrawItem);
    }), { threshold: .3 });
    let queued = false;
    function follow() {
        queued = false; const height = innerHeight;
        scrolled.forEach((item) => { const rect = item.root.getBoundingClientRect(); const amount = (height * .9 - rect.top) / (height * .45 + rect.height * .5); show(item.path, item.length, Math.max(0, Math.min(1, amount))); });
    }
    const queue = () => { if (!queued && scrolled.length) { queued = true; requestAnimationFrame(follow); } };
    function prepare(root) {
        if (root.__inkDrawItem || document.body.classList.contains('ink-builder-design') || reduced.matches) return;
        const svg = root.querySelector('svg'), path = root.querySelector('.ink-el-vector-path'); let config;
        try { config = JSON.parse(root.getAttribute('data-ink-draw')); } catch (error) { return; }
        if (!svg || !path || !config || !path.getTotalLength()) return;
        const item = root.__inkDrawItem = { root, svg, path, config, length: measure(svg, path) };
        show(path, item.length, 0);
        if (config.on === 'scroll') { scrolled.push(item); queue(); } else if (config.on === 'load') play(item); else observer.observe(root);
    }
    function scan() { document.querySelectorAll('[data-ink-draw]').forEach(prepare); }
    addEventListener('scroll', queue, { passive: true, capture: true });
    addEventListener('resize', () => { scrolled.forEach((item) => { item.length = measure(item.svg, item.path); }); queue(); }, { passive: true });
    new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan); else scan();
})();`;
