# Liquid rendering for Builder content

Builder content is authored once and rendered per request. Inkwell never evaluates stored
Builder HTML, custom CSS, or custom JS as Ruby/ERB: a page that hosts customer-authored
layouts must not turn author-typed `<%= ... %>` into server-side code execution.

## Stored format

The Builder keeps dynamic bindings as Inkwell tokens in the stored block data:

- Field tokens — `{{ site.name }}`, `{{ page.title }}`, `{{ post.excerpt }}`,
  `{{ author.name }}`, and plugin-registered sources such as `{{ product.title }}`.
- Loops — `{{ loop posts:3 }} … {{ /loop }}`, `{{ loop pages:5 }} … {{ /loop }}`,
  `{{ loop author_posts:9 }} … {{ /loop }}`, and plugin-registered loop names. The
  optional `:n` limit is capped at 100 items per loop.
- Embedded block-editor content — `{{ blocks }}`, rendered through `BlockRenderer` for the
  current record with the `page_builder` block excluded to avoid recursion.

Tokens are stored verbatim by the Builder save action, the captured-site importer, template
seeding, and agent workspace tools. No conversion happens on save.

## Renderer

`PageBuilder::ContentRenderer` (`plugins/page_builder/app/services/page_builder/content_renderer.rb`)
translates Inkwell's token syntax into Liquid and renders it in a strict sandbox:

- **Allow-listed tags only** — `assign`, `capture`, `case`, `comment`, `cycle`, `decrement`,
  `echo`, `for`, `if`, `ifchanged`, `increment`, `raw`, `tablerow`, `unless`, plus the
  `#` inline comment. `include` and `render` are not registered (no partials/filesystem).
- **Strict parsing and filters** — Liquid error mode is `:strict` and unknown filters raise
  instead of being ignored. Resource limits bound render length, render score, and assign
  score.
- **Read-only Drops** — `site`, `page`, `post`, `author`, and plugin sources are Liquid Drops
  exposing only the fields declared in `PageBuilder::DataSources` (plus plugin-registered
  source definitions). Methods such as `{{ page.destroy }}`, `{{ page.attributes }}`,
  `{{ page.class }}` and associations such as `{{ site.users }}` resolve to `nil` and render
  nothing.
- **Safe loop resolution** — core loops map to code-owned symbols in
  `PageBuilder::DataSources::LOOP_RESOLVERS`. Plugins register a callable under
  `"resolver"` (received the render context: `site`, `post`, `author`, `locals`). String
  `"scope"` values are never evaluated or sent.
- **Deterministic failure handling** — unknown variables and unknown fields render empty.
  Unknown loop tokens and stray `{{ /loop }}` tokens are emitted verbatim as inert text.
  Literal `<%`, `<%= ... %>` and `%>` in stored content are plain text to Liquid and are
  emitted inert; nothing executes. If Liquid raises for any reason, the error is logged with
  the record label and the raw stored content is returned, so a content error never 500s the
  page.

`PageBuilder::BuilderBlockComponent` renders body HTML, custom CSS and custom JS through
`ContentRenderer` and joins the design-kit link, inherited site styles, custom style block,
content, and custom script with `html_safe` — the same output contract the old inline ERB
renderer had, without evaluating Ruby. `ThemeRuntime::ContentHtml` (for `page_builder` blocks
exposed through the theme data contract) uses the same renderer.

## Extending data sources

The canvas preview reads `PageBuilder::DataSources.catalog`, which strips server-only loop
resolver keys before serializing. A plugin adds fields and loops with the existing hooks:

```ruby
Inkwell::Hooks.on_filter(:builder_data_sources, source: "commerce") do |sources|
  sources.merge("product" => {
    "label" => "Product",
    "fields" => { "title" => "Title", "price" => "Price" },
    "plugin" => "commerce"
  })
end

Inkwell::Hooks.on_filter(:builder_loop_sources, source: "commerce") do |loops|
  loops.merge("products" => {
    "label" => "Products",
    "var" => "product",
    "resolver" => ->(context) { next [] unless context.site; context.site.products.published.to_a },
    "plugin" => "commerce"
  })
end
```

`resolver` must be a callable (or a symbol naming an entry in
`PageBuilder::DataSources::LOOP_RESOLVERS`). It runs in Ruby code owned by the plugin, not
from author strings. Plugin source records are supplied through render `locals` (for example
`ContentRenderer.render(content, locals: { product: product })`).

Plugin data sources may also declare `"resolver" => ->(context) { ... }`. The renderer calls
it when no local value is supplied (context exposes `request_params`, `site`, `view_context`
and the current records), and strips resolver keys from the editor catalog. The Convert
plugin uses this for `{{ utm.source }}` and friends on public pages.

## Migration from ERB-era records

Before this change the Builder stored ERB converted from tokens. `PageBuilder::ErbToTokens`
(`lib/tasks/builder_liquid.rake`) reverses that deterministic mapping:

```sh
# Dry run (default): reports what would change and any unmatched ERB record ids.
bin/rails builder:liquid_migrate

# Persist the conversion.
APPLY=1 bin/rails builder:liquid_migrate
```

The task is idempotent and scans Page/Post `content` and `draft_content` `page_builder`
blocks (`html`, `custom_css`, `custom_js`), builder workspace `customCss`/`customJs`, theme
part overrides and revisions, and editable region data. Known patterns convert back to
`{{ }}` tokens; any remaining `<%` that does not match a known pattern is left as inert text
and its record ids are printed for manual review. Loops are only converted when their
`<% end %>` tags are balanced, so no half-converted loops are written. Plugins that migrated
their loop registry from `"scope"` strings to `"resolver"` callables can also keep a
`"legacy_scope"` key so old stored loop ERB migrates deterministically.

## Tests

- `spec/services/page_builder/content_renderer_spec.rb` — token resolution, loops, blocks,
  sandboxing, and error fallback.
- `spec/services/page_builder/erb_to_tokens_spec.rb` — round-trip conversion, dry-run/apply,
  idempotency, and unmatched reporting.
- `spec/requests/dynamic_content_spec.rb`,
  `spec/requests/page_templates_spec.rb`, and
  `spec/requests/plugin_extensibility_spec.rb` — end-to-end rendering through the Builder
  and theme/template paths.
