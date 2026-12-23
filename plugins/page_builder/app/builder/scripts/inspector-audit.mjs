// Usage: node scripts/inspector-audit.mjs <sign-in link> <builder page URL> [--no-behaviour] [--types=a,b]
// Nothing is saved: every write the builder makes is answered without reaching the server.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import puppeteer from 'puppeteer-core';
const [signIn, page, ...flags] = process.argv.slice(2); const here = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(here, 'inspector-audit.browser.js'), 'utf8'); const only = flags.find((flag) => flag.startsWith('--types='))?.slice(8).split(',');
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 600000 });
// The page itself cannot save either: if the browser dies, requests held by interception would go through.
const noWrites = () => { const real = window.fetch; window.fetch = (input, init = {}) => (/^(GET|HEAD)$/i.test(init.method || input?.method || 'GET') ? real(input, init) : Promise.resolve(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }))); navigator.sendBeacon = () => true; const send = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function open(method, ...rest) { return send.call(this, /^(GET|HEAD)$/i.test(method) ? method : 'GET', ...rest); }; };
const open = async () => {
    const tab = await browser.newPage(); await tab.setViewport({ width: 1440, height: 900 }); await tab.evaluateOnNewDocument(noWrites); await tab.setRequestInterception(true);
    tab.on('request', (request) => (['GET', 'HEAD'].includes(request.method()) ? request.continue() : request.respond({ status: 200, contentType: 'application/json', body: '{}' })));
    await tab.goto(page, { waitUntil: 'domcontentloaded' }); await tab.waitForFunction('window.builder?.studio && window.builder.runtime?.canvas', { timeout: 40000 }); await new Promise((r) => setTimeout(r, 1500)); await tab.evaluate(source); return tab;
};
const login = await browser.newPage(); await login.goto(signIn, { waitUntil: 'domcontentloaded' }); await login.close();
const tabs = await Promise.all(Array.from({ length: 5 }, open));
const types = only || await tabs[0].evaluate(() => window.builder.runtime.elements.list().map((item) => item.type));
const queue = [...types]; const issues = [];
await Promise.all(tabs.map(async (tab) => { while (queue.length) { const type = queue.shift(); issues.push(...await tab.evaluate((options) => window.inkInspectorAudit(options), { types: [type], behaviour: !flags.includes('--no-behaviour') })); } }));
await browser.close();
const grouped = new Map(); issues.forEach((issue) => { const key = `${issue.kind} | ${issue.control} | ${issue.detail}`; grouped.set(key, [...(grouped.get(key) || []), issue.type]); });
console.log(`${types.length} element types, ${issues.length} findings, ${grouped.size} distinct`);
[...grouped].sort().forEach(([key, list]) => console.log(`${key}  [${list.length}: ${[...new Set(list)].slice(0, 4).join(', ')}]`)); process.exitCode = issues.length ? 1 : 0;
