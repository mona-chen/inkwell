// Builds the page templates offered on "New page" from the sources in templates/.
//
// Each template is composed in the real Builder, exported exactly as a saved page would be, and
// photographed. Needs a running local Inkwell with one page per template to work in:
//
//   node scripts/build-templates.mjs --base http://acme.localhost:3100 --login "<sign-in link>" \
//     --page guide=19 --page low-light=21 [--form frm_x] [--shots dir] [--write]
//
// --write updates page_templates/ (JSON and previews); without it only screenshots are taken.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { TEMPLATES } from "../templates/index.mjs";

const args = process.argv.slice(2);
const option = (name, fallback = "") => { const index = args.indexOf(`--${name}`); return index < 0 ? fallback : args[index + 1]; };
const pages = Object.fromEntries(args.flatMap((arg, index) => (arg === "--page" ? [args[index + 1].split("=")] : [])));
const base = option("base"), form = option("form"), write = args.includes("--write");
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.resolve(root, "../../page_templates");
const previews = path.resolve(root, "../../../../public/page_template_previews");
const shots = option("shots", path.join(root, "tmp-templates"));
const chrome = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
fs.mkdirSync(shots, { recursive: true });
if (write) [out, previews].forEach((dir) => fs.mkdirSync(dir, { recursive: true }));

const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ["--no-first-run", "--hide-scrollbars", "--use-gl=angle", "--enable-unsafe-swiftshader"] });
const editor = await browser.newPage();
await editor.setViewport({ width: 1440, height: 900 });
if (option("login")) await editor.goto(option("login"), { waitUntil: "networkidle2" });

const compose = async (template, { convert }) => {
  if (!template.children) return; // Designed by hand in the Builder: the page itself is the source.
  await editor.evaluate(async (design, children, title) => {
    const { builder } = window;
    const run = async (name, input) => {
      const result = await builder.copilotTools.execute(name, input);
      const text = typeof result.content === "string" ? result.content : JSON.stringify(result.content);
      if (/"ok":\s*false|^error/i.test(text.slice(0, 200))) throw new Error(`${name}: ${text.slice(0, 600)}`);
      return text;
    };
    if (design) {
      await run("replace_page", { settings: { title, backgroundColor: design.colors.background }, children: [{ type: "frame", settings: {}, styles: {} }] });
      await run("set_design_tokens", { tokens: design });
      await run("replace_page", { settings: { title, backgroundColor: design.colors.background }, children });
    }
    await new Promise((resolve) => setTimeout(resolve, 1200));
  }, template.design, template.children({ form: convert }), template.key);
};

// What a page created from the template starts with. Ids of the authoring site stay out of it.
const exported = () => editor.evaluate(() => {
  const { builder } = window;
  const store = JSON.parse(JSON.stringify(builder.getData()));
  delete store.settings.components; // The authoring site's component library.
  return { html: builder.getHtml().replace(/data-convert-url="[^"]*"/g, 'data-convert-url=""'), store };
});

const photograph = async (url, name, viewport, preview) => {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  await page.goto(url, { waitUntil: "networkidle2", timeout: 45000 });
  await page.evaluate(async () => {
    document.querySelectorAll('.convert-branding, [data-convert-branding]').forEach((badge) => badge.remove());
    await document.fonts.ready;
    for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((resolve) => setTimeout(resolve, 160)); }
    window.scrollTo(0, 0); await new Promise((resolve) => setTimeout(resolve, 1500));
  });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 0) console.log(`  ! ${name}: ${overflow}px sideways overflow`);
  await page.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true });
  if (preview) {
    const height = Math.min(2400, await page.evaluate(() => document.documentElement.scrollHeight));
    await page.setViewport({ ...viewport, deviceScaleFactor: 0.5 });
    await new Promise((resolve) => setTimeout(resolve, 800));
    await page.screenshot({ path: preview, type: "webp", quality: 82, clip: { x: 0, y: 0, width: viewport.width, height }, captureBeyondViewport: true });
  }
  await page.close();
};

for (const template of TEMPLATES) {
  const id = pages[template.key];
  if (!id) continue;
  await editor.goto(`${base}/builder/page/${id}`, { waitUntil: "networkidle2" });
  await editor.waitForFunction(() => window.builder?.runtime && !document.querySelector(".spin-loader"), { timeout: 30000 });
  if (write) {
    const usesForm = JSON.stringify(template.children?.({ form: true }) || "").includes('"convert-form"');
    await compose(template, { convert: true });
    fs.writeFileSync(path.join(out, `${template.key}.json`), JSON.stringify(await exported()));
    if (usesForm) {
      await compose(template, { convert: false });
      fs.writeFileSync(path.join(out, `${template.key}.plain.json`), JSON.stringify(await exported()));
    }
  }
  await compose(template, { convert: form || true });
  const url = await editor.evaluate(async () => (await window.persistBuilderDocument(true)).public_url);
  await photograph(new URL(url, base).href, `${template.key}-desktop`, { width: 1440, height: 900 }, write && path.join(previews, `${template.key}.webp`));
  await photograph(new URL(url, base).href, `${template.key}-phone`, { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  console.log(`${template.key} done`);
}
// Chrome sometimes never answers a close while a shader is running.
await Promise.race([browser.close(), new Promise((resolve) => setTimeout(resolve, 3000))]);
browser.process()?.kill("SIGKILL");
process.exit(0);
