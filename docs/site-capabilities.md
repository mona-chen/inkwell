# Site capability tiers

Inkwell hosts sites at different trust levels. A **trusted** site (the default, e.g. the
bundled blog) keeps every feature. A **customer** site is operated by a customer whose
admins must not be able to run server-side code, change installation-wide state, or manage
plugins and themes for the whole installation.

The tier lives on `sites.capability_tier` (`trusted` or `customer`, default `trusted`) and is
read through `Site#capability?(name)`. The single registry is
`SiteCapabilities::CAPABILITIES` in `app/models/concerns/site_capabilities.rb`.

## Registry

| Capability | Trusted | Customer | Gates | Server-side enforcement points |
| --- | --- | --- | --- | --- |
| `theme_install` | on | off | ZIP/GitHub theme imports, theme repository sources, GitHub App connections, remote theme builds, and activation of themes outside the customer allow-list | `Admin::ThemesController#import`, `Admin::ThemeRepositorySourcesController` (all actions), `Admin::GithubConnectionsController` (all actions), MCP `theme.release_build` / `theme.release_activate` / `theme.release_rollback`, `ThemeRuntime::Releases.activate!` (allow-list), themes page |
| `theme_delete` | on | off | Deleting an installed theme release for the whole installation | `Admin::ThemesController#destroy`, themes page delete button |
| `theme_code_edit` | on | off | Editing theme routes, editable regions, theme parts, and the site header/footer design parts that store server-side template code | `Admin::ThemeRoutesController`, `Admin::ThemeRegionsController`, `Admin::ThemePartsController`, `Admin::DesignController#edit_part`, MCP `theme.route_update_seo` |
| `live_plugins` | on | off | Staging/activating live frontend plugin releases (CSS/JavaScript) and reading/updating their public settings | `Admin::LivePluginsController`, MCP `inkwell.plugin_stage` / `inkwell.plugin_activate` / `live.*` tools, settings page deployment controls |
| `plugin_management` | on | off | Activating/deactivating installed Rails plugins (an installation-wide action) | `Admin::PluginsController#activate/#deactivate`, `Multisite::Admin::SitePluginsController#set_mode/#activate/#deactivate`, sidebar and command-palette navigation |
| `mcp_write` | on | off | Any non-read-only MCP/Agent Access tool, and creating credentials with write scopes | `Inkwell::Mcp::Tool#available_for?`, `AgentAccess::Registry#tools` / `#call`, `Admin::AgentCredentialsController#create`, settings page credential scopes |
| `raw_html_server` | on | off | Website imports (capture list/read/import), publishing the original imported HTML track, and serving original imported HTML | `Admin::WebsiteImportsController`, `Admin::WebsiteImports::ApplicationsController`, `Admin::PagesController#publish_original_import`, `BulkContentActions` (`publish_original`), `PagePolicy#publish_original_import?`, `PageBuilder::BuilderController` capture endpoints and `publish_original_import`, `RendersPublicPage`, sidebar navigation |
| `custom_code` | on | on (default) | Site-wide custom CSS/scripts in Settings, per-page Builder custom CSS/JS, MCP `inkwell.settings_update`, and custom CSS/JS edits through Builder workspaces | `Admin::SettingsController#show/#update`, `Admin::SettingsPage` section navigation, `PageBuilder::BuilderController#save`, `AgentAccess::SettingsTools`, `AgentAccess::WorkspaceTools` |

Trusted sites have every capability enabled. Customer sites have only `custom_code`
enabled by default. The customer default for `custom_code` exists so existing customers can
keep styling their pages; it is intentionally a separate flag and will later be driven by
commercial entitlements.

## Per-site overrides

Overrides live in `sites.settings["capabilities"]`:

```json
{
  "capabilities": {
    "theme_install": false,
    "custom_code": true
  }
}
```

The rule is **restrict-only**, with one exception:

- A tier-granted capability can be turned off for a site (`false`).
- A tier-denied capability cannot be granted by an override (e.g. a customer site setting
  `theme_install: true` still resolves to `false`).
- `custom_code` can be granted or revoked per site because it is the entitlement-driven
  capability.

`Site#capability?` raises `ArgumentError` for an unknown capability name so typos fail loudly.

## Enforcement and responses

UI hiding is presentation only; every server-side entry point checks the capability first.
Controllers include `SiteCapabilityGate` (`app/controllers/concerns/site_capability_gate.rb`)
and use `require_site_capability!` or `enforce_site_capability!`. Disabled capabilities
return HTTP 403 with a clear message:

- HTML/plain requests: `Forbidden: the <capability> capability is disabled for this site (capability tier: customer).`
- JSON requests: `{"error": "...", "capability": "theme_install"}`
- Builder JSON endpoints: `{"error": "...", "capability": "custom_code"}`
- MCP tool calls are hidden from `tools/list` and rejected by `AgentAccess::Registry#call`
  with a JSON-RPC tool error carrying the same message. (MCP uses JSON-RPC rather than HTTP
  status codes.)

The API v1 surface is currently read-only, so no capability-gated API action exists. Every
API v1 resource is scoped through `Current.site`; `SiteCapabilityGate` is included in
`Api::BaseController` so future write endpoints can use the same gate.

Admin navigation is filtered by `Admin::Shell` (sidebar), `Admin::Topbar` (command palette),
`Admin::ThemesPage`, and `Admin::SettingsPage` so disabled features are hidden for customer
sites.

## Installation-wide themes

`themes` has no `site_id`: installed theme releases live in `app/themes/<slug>` and are shared
by every site in the installation. `ThemePackages::Remover` deletes a release by slug across
the installation and refuses while any site still uses it.

- Customer sites can **never install or delete** themes, connect a theme repository or
  GitHub App, or build a theme. Those actions require `theme_install` / `theme_delete`.
- Customer sites can activate only an allow-listed released theme. The allow-list defaults to
  the bundled `default` and `mono` themes
  (`SiteCapabilities::DEFAULT_CUSTOMER_THEME_ALLOWLIST`).
- The allow-list is per site and can be configured either as a site option
  (`site.set_setting!("customer_theme_allowlist", %w[default mono])`) or in
  `sites.settings["customer_theme_allowlist"]` (array or comma-separated string).
- Every activation path calls `ThemeRuntime::Releases.activate!`, which enforces the
  allow-list: admin activation, onboarding, theme repository activation, MCP release
  activation, and rollback. A rejected activation returns 403 for admin requests and a
  `ThemeRuntime::Releases::Disallowed` error for service/agent callers.
- Trusted sites are unrestricted (`Site#allowed_theme_releases` returns `nil`).
- Theme preview is read-only and does not change `site.active_theme`; it remains available for
  inspecting installed releases.

See `docs/theme-packages.md` for theme packaging and deployment details.

## Open issues / follow-ups

- Themes and Rails plugins remain installation-wide in this architecture. A customer site
  can activate only allow-listed themes, but all sites still share one Rails process, Gemfile
  and installed plugin set. Full isolation would require separate deployments or stronger
  process-level separation.
- `custom_code` is on for customer sites by default pending entitlements. Custom CSS/scripts
  run on the customer's own public pages only; the flag already controls Settings, Builder
  page code and MCP writes.
- `theme_code_edit` also gates `Admin::DesignController#edit_part` (site header/footer part
  pages) per the product requirement; customers can still edit ordinary Builder pages.
