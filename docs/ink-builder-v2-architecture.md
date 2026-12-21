# Ink Builder v2 architecture

Ink Builder v2 is a page builder, not an evolution of the original email composer. The v1 `Page → Block → Grid → Cell → elementLists` hierarchy is retired as an editor contract. V2 follows the successful parts of Elementor's architecture while keeping Ink's implementation framework-independent and Rails-friendly.

## Reference map

The design is based on these local Elementor sources:

- Element models and recursive collections: `references/elementor/assets/dev/js/editor/elements/models/` and `elements/collections/elements.js`.
- Element type registry: `references/elementor/assets/dev/js/editor/elements/manager.js` and `elements/types/`.
- Settings model and control metadata: `references/elementor/assets/dev/js/editor/elements/models/base-settings.js`.
- Control stack and panel regions: `references/elementor/assets/dev/js/editor/views/controls-stack.js` and `regions/panel/`.
- Responsive editing: `references/elementor/assets/dev/js/editor/regions/responsive-bar/` and frontend breakpoints.
- Generated styles: `references/elementor/assets/dev/js/editor/utils/stylesheet.js` and `controls-css-parser.js`.
- Modern atomic elements and CSS conversion: `references/elementor/modules/atomic-widgets/elements/` and `css-converter/`.

We copy the architectural ideas, not Elementor's WordPress/PHP coupling, Backbone/Marionette runtime, global variables, or remote-render protocol.

## Non-negotiable rules

1. The document is a recursive element tree. Any element that declares child support may contain compatible children.
2. Element definitions are registered data and behavior, never a central switch statement.
3. Settings are plain values validated against control schemas. Controls render from schemas rather than each element manually constructing panel classes.
4. Style settings generate disposable scoped CSS. Editor overlays never alter component geometry.
5. Responsive values use one inheritance contract and one global device mode.
6. Every edit is a command and can participate in undo/redo.
7. Canvas, preview, and published output share one renderer and one style engine.
8. Editor chrome is isolated from canvas CSS. Bootstrap may remain in legacy chrome only while the v2 panel replaces it.
9. Templates and design kits are document fragments composed from registered elements, not bespoke layout modes hidden in Grid.
10. The v2 store is authoritative. V1 saved-page compatibility is not a requirement.
11. Placeholders are chrome, never design data. A placeholder size floor (the 120x80 minimum that keeps a fresh Frame grabbable) yields whenever the element decides its own size on that axis — an explicit size, or a content hug such as `fit-content` — and an empty Frame's footprint comes from editor CSS, so it can never publish or pin a designed element.
12. An element declares no size it did not choose. A Frame stores neither a width nor a height by default, so CSS flow decides it: it fills its parent in a block, its grid column, or a stretched flex track. Hugging is opt-in (`width: 'fit-content'` for a pill, chip, or badge); a fixed size is `{ size, unit }`. Documents written before this contract carry the old placeholder `fit-content` on every Frame, which silently overrode `justify-items: stretch`; `EditorDocument.normalize` drops it once, keyed on `settings.sizingContract`, so a later explicit Hug the author writes survives the next load.
13. An icon is a stored value, not a name the author has to guess. `settings.icon` is either a bare Material Symbols ligature (`arrow_forward` — snake_case, a font glyph, so the canvas and published output both need the font the design kit imports) or a prefixed vendored icon (`lucide:eye-off`, `phosphor:eye-slash` — inline SVG from `src/vendor/`, font-free and identical everywhere). A bare kebab-case name can never be a Material ligature, so `resolveIcon` resolves it to the vendored icon of that name instead of printing it on the page, and `searchIcons` backs the `search_icons` Copilot tool so the model finds a real name rather than inventing one.

## V2 document contract

```json
{
  "version": 2,
  "type": "page",
  "settings": {
    "title": "Blank",
    "breakpoints": { "desktop": null, "tablet": 1024, "mobile": 767 },
    "theme": { "colors": {}, "typography": {}, "spacing": {} },
    "customCss": "",
    "customJs": ""
  },
  "children": [
    {
      "id": "stable-id",
      "type": "container",
      "settings": {},
      "styles": {
        "base": {},
        "tablet": {},
        "mobile": {},
        "hover": {},
        "focus": {}
      },
      "children": []
    }
  ]
}
```

`type` selects an element definition from `ElementRegistry`. `settings` affects content/behavior. `styles` contains design values. `children` is present only for elements whose definition accepts children. Editor-only state—selection, hover, open panel section, active device—is never persisted in the document.

## Element definition contract

Each registered definition supplies:

- `type`, `title`, `icon`, `category`, and search keywords.
- `defaults()` for settings/styles/children.
- `controls`, grouped into Content, Style, and Advanced sections.
- `acceptsChild(parent, child)` and optional `canBeChildOf` rules.
- `render(context, node)` returning semantic DOM.
- Optional lifecycle hooks: `mount`, `update`, `unmount`.
- Optional style schema mapping values to selectors and CSS declarations.

Container, Flexbox, Grid, Div, Heading, Paragraph, Image, Button, SVG, Divider and Spacer are foundation elements. Magic UI components build on the same contract and may expose lifecycle hooks for measured animation.

## Dynamic content rendering

Builder HTML, custom CSS and custom JS are stored as normalised HTML containing `{{ }}`
tokens (`{{ site.name }}`, `{{ page.title }}`, `{{ post.title }}`, `{{ author.name }}`,
`{{ loop posts:3 }}…{{ /loop }}`, `{{ blocks }}`, plus plugin-registered sources). The
tokens are saved verbatim and rendered per request by `PageBuilder::ContentRenderer` through
Liquid in strict, sandboxed mode — stored Builder content is never evaluated as Ruby/ERB.
Core and plugin loop sources resolve through code-owned symbols or `"resolver"` callables in
`PageBuilder::DataSources`, and Drops expose only allow-listed fields. Unknown variables
render empty, unknown loop tokens stay inert text, literal `<%` is plain text, and Liquid
errors log and fall back to raw content instead of failing the page. `BuilderBlockComponent`
and `ThemeRuntime::ContentHtml` share this renderer; the v2 canvas keeps previewing the same
tokens with sample data. See `docs/liquid-rendering.md` and the `builder:liquid_migrate` rake
task for converting ERB-era records back to tokens.

## Editor services

- `EditorDocument`: normalized tree, id index, traversal, insertion, movement, duplication and removal.
- `ElementRegistry`: definitions and creation. Plugins extend it without editing a switch.
- `CommandHistory`: execute/undo/redo transactions and coalesce live control input.
- `ControlRegistry`: maps schema types to panel control renderers.
- `ResponsiveManager`: active device, breakpoints, inheritance and preview width.
- `StyleEngine`: turns element style schemas into scoped CSS by breakpoint/state.
- `SelectionManager`: selected/hovered node ids and breadcrumb path.
- `PanelManager`: library, element controls, page settings, theme settings and navigator routes.
- `CanvasRenderer`: keyed recursive rendering, lifecycle cleanup and overlay coordinates.
- `DragDropManager`: tree-aware placement intents (`before`, `inside`, `after`) validated by definitions.

Services communicate through an event bus and commands, not globals. The temporary `window.builder` API is an adapter during implementation, not the v2 contract.

## Panel structure

The panel follows Elementor's useful separation:

- Elements: searchable categorized element library and reusable templates.
- Edit element: Content, Style, Advanced tabs generated from the selected definition.
- Navigator: full tree with rename, hide, lock, reorder and nesting.
- Page settings: document layout, SEO-level metadata, body background and custom code.
- Theme: global colors, typography, spacing, breakpoints and reusable style tokens.
- History: undo/redo timeline.

Controls use consistent rows, labels, help, responsive device indicator, reset/inherit state, conditions and validation. A control changes model data; it never reaches into arbitrary component DOM.

## Styling and responsiveness

Each element owns a stable `.ink-el-{id}` scope. The style engine emits one style node for the document, ordered desktop-first and then breakpoint overrides. Responsive values inherit from the next wider device when absent. State styles use explicit pseudo-state buckets. Global theme tokens resolve to CSS custom properties.

The active editor device changes only the canvas viewport and the responsive value being edited. It does not add design classes that alter the page differently from publication.

Frame height is editor state, never part of the document. The frame follows the design by default: content inserted or grown below its edge extends it, and a ResizeObserver catches reflow from fonts and media that lands after the last document event. A height the author typed or dragged pins that device, and Fit to content (the ↕ control in the responsive bar, or a double-click on the S grip) re-arms following.

Design is a camera; Preview is a reader. In Design the frame sits inside an `overflow: hidden` stage and the wheel pans the workspace, so the page can never scroll under the pointer. Preview hands the wheel back to the browser: the stage becomes the scroll container and the frame returns to normal flow, with the camera's fit-width applied as `zoom` rather than `transform` so the scroll height is the page's real height. The stage must stay scrollable in Preview — a reader that cannot reach the bottom of the page is a broken preview.

## Rendering lifecycle

1. A command updates the document tree.
2. The document emits a narrow change event with affected ids.
3. The renderer updates keyed nodes and calls lifecycle hooks.
4. The style engine regenerates affected scoped rules.
5. Selection overlays remeasure without entering document flow.
6. Serialization stores only the normalized document.

Published output uses the same element definitions and generated CSS. Editor helpers and lifecycle tooling are omitted.

## Implementation sequence

1. Core document/registry/events/history/responsive/style services.
2. Schema control renderer and panel routes.
3. Recursive canvas renderer, selection overlays and tree-aware drag/drop.
4. Foundation elements and design-token settings.
5. Design kit/template fragments.
6. Magic UI lifecycle components.
7. Remove v1 classes, globals and templates after parity tests pass.
