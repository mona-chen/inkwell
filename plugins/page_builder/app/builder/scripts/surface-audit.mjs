// Usage: node scripts/surface-audit.mjs <sign-in link> <builder page URL> [screenshot folder]
// Opens every part of the editor at laptop and desktop widths, light and dark. Nothing is saved.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import puppeteer from 'puppeteer-core';
const [signIn, page, shots] = process.argv.slice(2); const source = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'surface-audit.browser.js'), 'utf8');
const pick = (type) => `(() => { const rt = window.builder.runtime; const walk = (list) => { for (const n of list) { if (n.type === '${type}') return n; const hit = walk(n.children || []); if (hit) return hit; } }; const n = walk(rt.document.data.children); if (n) rt.selection.select(n.id); })()`;
const click = (selector) => `document.querySelector(${JSON.stringify(selector)})?.click()`;
const SURFACES = [
    ['nothing-selected', 'window.builder.runtime.selection.clear()'], ['text-selected', pick('heading')], ['frame-selected', pick('frame')],
    ['insert', click('[data-explorer="insert"]')], ['page-tab', click('[data-explorer="page"]')], ['agent', click('.tab-item[data-tab="copilot"]')], ['code-tab', click('.tab-item[data-tab="code"]')],
    ['pages-menu', click('#pageSwitcherButton')], ['actions-menu', click('[data-action="menu"]')], ['finder', click('[data-action="studio-finder"]')], ['shortcuts', 'window.builder.toggleHotkeys()'],
    ['history', click('[data-panel="history"]')], ['site-settings', click('[data-panel="site"]')], ['breakpoints', click('[data-studio-breakpoints]')], ['tablet', click('#tabletModeButton')], ['phone', click('#mobileModeButton')], ['code-editor', click('[data-smenu="code"]')],
    // Following a layer the AI just changed, down to the last section and back, must only move the camera.
    ['follow-changes', `const kids = window.builder.runtime.document.data.children; window.builder.revealAiChange(kids[kids.length - 1].id); setTimeout(() => window.builder.revealAiChange(kids[0].id), 200)`],
    ['layer-menu', `${pick('heading')}; setTimeout(() => { const row = document.querySelector('.ink-explorer [data-ink-navigator-id]'); const r = row.getBoundingClientRect(); row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 40, clientY: r.top + 8 })); }, 100)`],
];
const VIEWS = [[1440, 900, 'dark'], [1180, 760, 'dark'], [1440, 900, 'light']];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const login = await browser.newPage(); await login.goto(signIn, { waitUntil: 'domcontentloaded' }); await login.close();
// The page itself cannot save either: if the browser dies, requests held by interception would go through.
const noWrites = () => { const real = window.fetch; window.fetch = (input, init = {}) => (/^(GET|HEAD)$/i.test(init.method || input?.method || 'GET') ? real(input, init) : Promise.resolve(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }))); navigator.sendBeacon = () => true; const send = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function open(method, ...rest) { return send.call(this, /^(GET|HEAD)$/i.test(method) ? method : 'GET', ...rest); }; };
const queue = VIEWS.flatMap((view) => SURFACES.map((surface) => [view, surface])); const all = new Map();
await Promise.all(Array.from({ length: 6 }, async () => {
    const tab = await browser.newPage(); await tab.evaluateOnNewDocument(noWrites); await tab.setRequestInterception(true);
    tab.on('request', (r) => (['GET', 'HEAD'].includes(r.method()) ? r.continue() : r.respond({ status: 200, contentType: 'application/json', body: '{}' }))); tab.on('dialog', (d) => d.accept());
    while (queue.length) {
        const [[width, height, theme], [surface, open]] = queue.shift(); await tab.setViewport({ width, height });
        try {
            await tab.goto(page, { waitUntil: 'domcontentloaded' }); await tab.waitForFunction('window.builder?.studio && window.builder.runtime?.canvas', { timeout: 20000 }); await new Promise((r) => setTimeout(r, 900));
            await tab.evaluate((t) => { document.documentElement.dataset.inkTheme = t; }, theme); await tab.evaluate(source); await tab.evaluate(open); await new Promise((r) => setTimeout(r, 450));
            for (const finding of await tab.evaluate('window.inkSurfaceAudit()')) all.set(finding, [...(all.get(finding) || []), `${surface}@${width}${theme[0]}`]);
            if (shots) await tab.screenshot({ path: `${shots}/${surface}-${width}-${theme}.png` });
        } catch (error) { all.set(`error | ${surface} ${error.message.slice(0, 100)}`, [`${width}${theme[0]}`]); }
    }
}));
await browser.close(); console.log(`${SURFACES.length} surfaces × ${VIEWS.length} views, ${all.size} distinct findings`);
[...all].sort().forEach(([finding, places]) => console.log(`${finding}  [${places.length}: ${places.slice(0, 3).join(', ')}]`)); process.exitCode = all.size ? 1 : 0;
