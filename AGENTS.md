## Ink application architecture

The admin and authentication interfaces use the application-owned `Ink`
Phlex components, conventional Rails forms, and progressively enhanced
Hotwire interactions. Keep component contracts, design tokens, controllers,
and JavaScript in this repository; do not introduce an external UI runtime or
compatibility vocabulary.

## Ink Builder architecture

The Ink Builder is a first-class, source-owned component — we edit the SOURCE and rebuild;
never inspect build output to understand behavior.

- **Source**: `plugins/page_builder/app/builder/src/`.
  - `core/` — the v2 runtime (EditorRuntime, BuilderV2, CanvasRenderer, PanelManager,
    DragDropManager, StyleEngine, the Ink element registries `inkElements.js`,
    `inkFoundationElements.js`, `inkMagicElements.js`, …). This is the source of truth for
    builder behavior.
  - `styles/` — editor chrome and canvas styles split into SCSS partials
    (`editor/_appbar.scss`, `_panel.scss`, `_controls.scss`, … and
    `canvas/_base.scss`, `_typography.scss`, `_button.scss`, `_boxes.scss`, `_data.scss`,
    `_content.scss`, `_media.scss`, `_magic.scss`). Editor chrome uses `--ink-editor-*`
    tokens with a dark (default) and `[data-ink-theme="light"]` palette.
  - `includes/` — only `TabsManager.js` (layout container switching) and
    `CustomCodeManager.js` (custom CSS/JS + the design-kit vocabulary) remain; the v1
    email-builder runtime is removed.
- **Build**: `npm run build` in `plugins/page_builder/app/builder/` (webpack + sass) compiles
  to `dist/builder.{js,css}` and auto-copies them to the git-ignored
  `public/page_builder_assets/` which the layout serves. `npm run watch` mirrors every
  rebuild; `npm run smoke` runs the regression harness. Rebuild only when editing `src/`.
- **Chrome**: the editor shell is a compact dark/light Elementor-style surface driven by SCSS
  tokens. Bootstrap is allowed only for isolated legacy/admin controls outside the canvas.
- **Canvas**: elements render from the v2 store (never templates) and emit semantic HTML with
  `.ink-el-*` hook classes plus element-level styles from the store. The canvas CSS in
  `src/styles/canvas/` is compiled into the editor iframe and, hoisted into the body, into
  published output. Canvas/page typography comes from page/theme settings — editor CSS never
  recolors or resizes page text.
- **Design vocabulary**: the base design-kit stylesheet
  (`themes/standard/1_column_layout/ink-design-kit.css`) is imported at build time by
  `CustomCodeManager` and injected inline into the canvas + panel, and mirrored at
  `public/page_builder_theme/ink-design-kit.css` for published pages. **Custom CSS/JS is a
  builder capability** (`builder.customCode`, Code tab): injected live into the canvas,
  persisted with the page (`custom_css`/`custom_js`), rendered ahead of the body on publish.
- **Designs are data, not markup**: a page's design is stored as the recursive v2 store
  (editable elements), the rendered HTML (`.ink-el-*` markers), and custom CSS/JS. Restyling
  the canvas CSS only changes how the canvas *looks*; it never touches stored data, so no
  design is ever lost.
- **Dynamic content is Liquid, never ERB**: stored Builder HTML/custom CSS/custom JS keep raw
  `{{ source.field }}`, `{{ loop name:n }}…{{ /loop }}` and `{{ blocks }}` tokens — never
  converted to Ruby at save time. `PageBuilder::ContentRenderer`
  (`plugins/page_builder/app/services/page_builder/content_renderer.rb`) renders them with
  Liquid in strict, sandboxed mode: Drops expose only the fields allow-listed in
  `PageBuilder::DataSources`, loop sources resolve through code-owned symbols or plugin
  `resolver` callables (never string scopes/eval/send), unknown variables render empty,
  unknown loop tokens stay inert text, literal `<%`/`<%= ... %>`/`%>` is plain text, and
  Liquid errors log and fall back to the raw content. `BuilderBlockComponent` and
  `ThemeRuntime::ContentHtml` use this renderer — never reintroduce
  `render inline: ..., type: :erb` for stored content. ERB-era records convert back with
  `bin/rails builder:liquid_migrate` (dry run by default; `APPLY=1` writes). See
  `docs/liquid-rendering.md`.

**Ownership (mental model)**: the Ink Builder OWNS the design vocabulary — the `.ink-el-*`
hook classes, the canvas stylesheets, the Ink element registries, and the renderer. The
Copilot is a thin AI that RIDES on the builder: it composes real builder element stores that
render 100% editable with builder markers, and puts its per-design styling in the page's
custom CSS. Everything the Copilot can emit must be reproducible by a human with the raw
builder — via the Elements library, the section-structure presets, or the Code tab — so the
builder is genuinely capable without AI, and the AI only automates what already exists.

**Copilot client tools**: the AI interacts with a design through `window.builder.copilotTools`
(`src/core/CopilotTools.js`) — a client-side tool surface that maps model tool calls onto the
LIVE v2 runtime (insert/update/set_styles/move/remove/duplicate/undo, css_edit, custom CSS).
Every call runs in the browser, is history-aware (undoable), and morphs the canvas in place.
The agent loop is client-driven: the server relays the model's tool calls over SSE
(`POST /plugins/ai_writer/chat` with `clientTools: true`), the widget executes them against
`builder.copilotTools`, and `POST /plugins/ai_writer/tool_result` resumes the loop. Only the
model's message history lives server-side (in-memory `CLIENT_SESSIONS`, TTL 600s).
The server is the loop's referee, not a pass-through: a tool payload that arrives cut off or empty
is relayed to the browser with its real reason (`argument_error`) instead of being retried as an
empty object, a completion judge checks the model's "done" against the request and the live tree
before a session closes, and a call that fails identically twice — or a run of rounds in which
nothing succeeds — ends the request with an explanation rather than spending the whole allowance.

Regression safety: `bin/rails builder:smoke` (Node/CDP harness in
`scripts/builder_smoke_test.js`) exercises builder load, real drag & drop, store
reconstruction, editability, panel routing, Structure, themes, the media picker, Clear, code
mode, the Design/Preview toggle, the classic-editor preview, publish cleanliness, and console
errors. Run it after any builder/template/layout change.
