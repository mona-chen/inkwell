# Tenant isolation audit

Date: 2026-12-21
Branch: `feat/pages-site-capabilities`

## Scope and method

Inkwell intentionally scopes tenant data explicitly through `Current.site` rather than a
global `default_scope` (`app/models/application_record.rb:4-6`). This makes every lookup
visible in review and makes a missing scope fail loudly, but it also means every controller,
job, API handler, MCP tool, Builder endpoint, media endpoint and import path needs to be
checked individually.

Audited:

- Every controller under `app/controllers/` and `plugins/*/app/controllers/`.
- Every controller route that takes a record id (`params[:id]`, `params[:record_id]`,
  `params[:post_id]`, `params[:menu_id]`, `params[:page_id]`, `params[:capture_id]`, …).
- API v1 controllers and bearer token lookup.
- MCP controller and every Agent Access tool (`app/services/agent_access/*`,
  `lib/inkwell/mcp/tool.rb`).
- Builder controllers (`plugins/page_builder/app/controllers/`), capture staging files,
  imported-site rendering and the `CapturedSiteImporter` service.
- Media delivery (`MediaFilesController`), Active Storage handling and media pickers.
- Website import model, job, admin controllers and importer.
- Background jobs under `app/jobs/` and `plugins/*/app/jobs/`.
- Multisite admin/self-serve controllers.

## Real leaks found and fixed

Each entry lists the location that was fixed, the issue, and the verdict.

1. **Cross-site taxonomy assignment via content params**
   - Location: `app/models/concerns/termable.rb:19-23` (used by admin posts/pages
     `category_ids`/`tag_ids` and model callers).
   - Issue: `Term.where(id: ids)` was unscoped, so a crafted `category_ids`/`tag_ids`
     payload could attach another site's terms to a post or page.
   - Fix: scope through `site.terms.where(taxonomy: taxonomy, id: ids)`.
   - Verdict: **fixed — real leak**.

2. **Cross-site featured image reference**
   - Location: `app/models/post.rb:15,61-64`, used through
     `app/controllers/admin/posts_controller.rb:95` (`featured_image_id`).
   - Issue: `featured_image_id` was accepted without verifying the media item belongs to the
     post's site; the MCP tool already scoped it, admin params did not.
   - Fix: `featured_image_belongs_to_site` validation (site id and image kind).
   - Verdict: **fixed — real leak**.

3. **Cross-site page parent reference**
   - Location: `app/models/page.rb:74,211-214`, used through
     `app/controllers/admin/pages_controller.rb:108` (`parent_id`).
   - Issue: a page could be parented to a page in another site, leaking titles/breadcrumbs.
   - Fix: `parent_belongs_to_site` validation.
   - Verdict: **fixed — real leak**.

4. **Cross-site menu item link target**
   - Location: `app/models/menu_item.rb:8,19-24` (the controller already scoped via
     `Current.site.pages` at `app/controllers/admin/menu_items_controller.rb:46`).
   - Issue: the polymorphic `linkable` association had no site check for model/console
     callers.
   - Fix: validate that linkables exposing `site_id` belong to the menu's site.
   - Verdict: **fixed — defense in depth**.

5. **Cross-site website capture enumeration/read/import**
   - Location: `plugins/page_builder/app/controllers/page_builder/builder_controller.rb:92-156,283-292`.
   - Issue: `tmp/site-captures/<capture_id>` is a shared directory. `workspace_captures`
     enumerated every directory and `workspace_capture`/`import_workspace_capture` read any
     payload by slug, so a site could inspect or import another site's captured site.
   - Fix: all capture endpoints now require `:raw_html_server` and
     `capture_visible_to_current_site?` — a capture owned by a `WebsiteImport` is visible only
     to that site; legacy unowned captures are visible only to trusted-tier sites. Unauthorized
     captures return 404. `capture_visible_to_current_site?` is at lines 283-292.
   - Verdict: **fixed — real leak**.

6. **Admin authorization ignored site membership**
   - Location: `app/controllers/admin/base_controller.rb:9-15`,
     `plugins/page_builder/app/controllers/page_builder/builder_controller.rb:272-275`,
     `plugins/multisite/app/controllers/multisite/onboarding_controller.rb:46-51`.
   - Issue: admin access checked only the user's role capability (`manage_site` / `admin?`).
     If a session was presented against another tenant host (shared cookie domain, tests,
     proxied requests), a site owner from site A could enter site B's admin, builder or
     onboarding.
   - Fix: admin/builder/onboarding access requires both the role capability and
     `Current.site` membership (`current_user.manages_site?(Current.site)`), except platform
     super-admins (`current_user.admin?`).
   - Verdict: **fixed — real leak**.

7. **Onboarding changed `active_theme` without validation or allow-list**
   - Location: `plugins/multisite/app/controllers/multisite/onboarding_controller.rb:25-33`;
     theme list filtered in `plugins/multisite/app/components/multisite/onboarding_page.rb`.
   - Issue: `@site.update!(active_theme: params[:active_theme])` accepted any string, bypassed
     theme readiness checks and the customer allow-list, and could point a site at an
     uninstalled theme.
   - Fix: onboarding activation now goes through `ThemeRuntime::Releases.activate!` (validates
     installed/ready theme, enforces the allow-list, syncs routes) and the page only lists
     themes the site may activate.
   - Verdict: **fixed — real leak / capability bypass**.

8. **Author pages and author post counts exposed cross-site posts**
   - Location: `app/controllers/authors_controller.rb:9`,
     `app/services/theme_runtime/serializer.rb:165`,
     `app/services/agent_access/editorial_tools.rb:40-41`,
     `app/components/admin/users_page.rb:81` (with site passed from
     `app/controllers/admin/users_controller.rb:9`).
   - Issue: `user.posts` is not site-scoped. A user granted a role on another site (via
     `multisite.user_sites`) could author posts on both sites, so site A's author page and
     post counts could reveal/count site B's posts.
   - Fix: all author post queries use `site.posts...where(author: user)`.
   - Verdict: **fixed — real leak**.

9. **MCP term counts were not explicitly scoped**
   - Location: `app/services/agent_access/editorial_tools.rb:55`.
   - Issue: `PostTerm.where(termable_type: "Post").group(:term_id).count` counted across all
     sites. Term ids belong to one site, so the exposure was limited, but the query was not
     tenant-scoped.
   - Fix: restrict to `ctx.site.terms.select(:id)`.
   - Verdict: **fixed — defense in depth**.

10. **Builder not-found responses rendered inside the Builder layout**
    - Location: `plugins/page_builder/app/controllers/page_builder/builder_controller.rb:263-270`.
    - Issue: requesting a missing/foreign `/builder/page/:id` raised inside `set_record`, and
      the themed 404 render picked the `page_builder` layout, which dereferenced the unset
      `@record` (500 instead of 404).
    - Fix: Builder endpoints answer missing records with a plain/JSON 404 before the Builder
      layout is resolved.
    - Verdict: **fixed — robustness/tenant boundary**.

## Verified scoped (no change needed unless noted)

### Admin controllers

- `app/controllers/admin/pages_controller.rb:8,20,27,93,102-104` — lists/builds/finds through
  `Current.site.pages`; `theme_routes_scope` uses `ThemeRoute.active_for(Current.site)`.
  **Scoped.**
- `app/controllers/admin/posts_controller.rb:7,20,27,89-91` — `policy_scope(Current.site.posts)`
  for lists and `Current.site.posts.friendly.find` for records. **Scoped.**
- `app/controllers/admin/media_controller.rb:13,20,35,70` — `Current.site.media_items`;
  `set_media_item` scoped. **Scoped.**
- `app/controllers/admin/menus_controller.rb:6,11-12` — `Current.site.menus`; menu page lists
  `Current.site.pages`. **Scoped.**
- `app/controllers/admin/menu_items_controller.rb:11,20,27,46,50` — menu via
  `Current.site.menus`, items via `@menu.menu_items`, linked page via `Current.site.pages`.
  **Scoped** (plus the model validation above).
- `app/controllers/admin/taxonomies_controller.rb:7,12,40` — `Current.site.terms`. **Scoped.**
- `app/controllers/admin/widgets_controller.rb:10,18,42` — `Current.site.widgets`. **Scoped.**
- `app/controllers/admin/comments_controller.rb:10,31-33` — comments joined through
  `posts.site_id = Current.site.id`. **Scoped.**
- `app/controllers/admin/post_revisions_controller.rb:4,10,16,18` — post via
  `Current.site.posts`; revisions through the scoped post. **Scoped.**
- `app/controllers/admin/templates_controller.rb:8,18-23,30,37` — `Current.site.pages`.
  **Scoped.**
- `app/controllers/admin/theme_routes_controller.rb:38,51` — route via
  `Current.site.theme_routes`; revisions through the route. **Scoped.**
- `app/controllers/admin/theme_regions_controller.rb:14,28,38` —
  `ThemeRuntime::EditableRegions.new(site: Current.site, ...)`. **Scoped.**
- `app/controllers/admin/theme_parts_controller.rb:6,31` —
  `ThemeRuntime::Parts.new(site: Current.site, ...)`. **Scoped.**
- `app/controllers/admin/theme_repository_sources_controller.rb:21,37,43` —
  `Current.site.theme_repository_sources`. **Scoped** (plus `theme_install` gate).
- `app/controllers/admin/github_connections_controller.rb:99` —
  `Current.site.github_app_connection`, OAuth state binds `site_id` + `user_id`. **Scoped**
  (plus `theme_install` gate).
- `app/controllers/admin/live_plugins_controller.rb:7,11` — `Current.site.live_plugins` and
  `plugin.releases`. **Scoped** (plus `live_plugins` gate).
- `app/controllers/admin/plugins_controller.rb:3-4` — `InstalledPlugin` is installation-wide;
  controller is platform-super-admin only and gated by `plugin_management`. **Intentional /
  global**.
- `app/controllers/admin/agent_credentials_controller.rb:9,21` —
  `Current.site.agent_credentials`, owner check via `manages_site?`. **Scoped** (plus
  `mcp_write` gate on write scopes).
- `app/controllers/admin/api_tokens_controller.rb:8,26` — `Current.site.api_tokens`.
  **Scoped.**
- `app/controllers/admin/website_imports_controller.rb:7,10,14,24,29,41` —
  `Current.site.website_imports`. **Scoped** (plus `raw_html_server` gate).
- `app/controllers/admin/website_imports/applications_controller.rb:7` —
  `Current.site.website_imports.find`; capability gate added. **Scoped.**
- `app/controllers/admin/users_controller.rb:7,11,65` — `Current.site.users`; `Role` is
  global by schema. **Scoped.**
- `app/controllers/admin/profiles_controller.rb:44-46` — other users looked up in
  `Current.site.users`; self edits own record; `User#avatar_item_belongs_to_site` validates
  media ownership. **Scoped.**
- `app/controllers/admin/settings_controller.rb` — all reads/writes go through `Current.site`
  options/attributes; custom code keys gated by `:custom_code`. **Scoped.**
- `app/controllers/admin/design_controller.rb:3,14,23,29` — `Current.site` pages, site parts,
  and styles; `edit_part` gated by `:theme_code_edit`. **Scoped.**
- `app/controllers/admin/dashboard_controller.rb:4-21` — `Current.site` counts/lists and
  comment joins scoped by `posts.site_id`. **Scoped.**

### Public controllers and delivery

- `app/controllers/pages_controller.rb:8,10` — `Current.site.pages`. **Scoped.**
- `app/controllers/posts_controller.rb:9-11,29,33-35` — `Current.site.posts`/`terms`.
  **Scoped.**
- `app/controllers/comments_controller.rb:5` — post via `Current.site.posts`; comment created
  on that post. **Scoped.**
- `app/controllers/authors_controller.rb:5,9` — author from `Current.site.users`, posts from
  `Current.site.posts` (fixed). **Scoped.**
- `app/controllers/site_controller.rb:14,25,30,36,43-45` — `Current.site` throughout.
  **Scoped.**
- `app/controllers/media_files_controller.rb:3` — `Current.site.media_items.find`. Active
  Storage blob URLs are signed, public delivery paths; the app-facing `/media/:id/file` is
  tenant-scoped. **Scoped.**
- `app/controllers/theme_sites_controller.rb:6,15` — published page lookup scoped to
  `Current.site.pages`; `preview_theme` is platform-admin only. `asset` (line 25) serves
  installation-wide static theme assets by validated slug (`ThemePackages::Runtime#asset_file`
  rejects traversal and dotfiles). **Acceptable — installation-wide public theme assets.**
- `app/controllers/theme_islands_controller.rb:28,67,78,114-119,136-138` — serializer uses
  `Current.site`; post/comment lookups use `Current.site.posts.published`. **Scoped.**
- `app/controllers/github_webhooks_controller.rb:3-12` — looks up
  `GithubAppConnection` by the path's `site_id`, then requires a valid per-connection HMAC
  signature and matching installation id; only enqueues syncs for that connection's sources.
  **Acceptable — webhook-authenticated, no cross-tenant read.**
- `app/controllers/mcp_controller.rb:52-59` — resolves the site from the middleware/default
  site, then looks up the bearer credential only in `site.agent_credentials`. A token from
  another site is rejected with 401. **Scoped.**
- `app/controllers/api/base_controller.rb:15-31` — resolves site the same way; bearer token is
  looked up only in `Current.site.api_tokens`. **Scoped.**
- `app/controllers/api/v1/site_controller.rb`, `pages_controller.rb:18`, `posts_controller.rb:20`,
  `media_controller.rb:5`, `taxonomies_controller.rb`, `menus_controller.rb:5,10` — every
  query is rooted at `Current.site`. **Scoped.**

### Builder

- `plugins/page_builder/app/controllers/page_builder/builder_controller.rb:13-14,24,52,57,62,72`
  — all lists/previews use `Current.site`; `set_record` (lines 294-300) resolves both pages
  and posts through `Current.site`. `Workspace.find_by` includes `site: Current.site`
  (line 165). **Scoped.**
- `plugins/page_builder/app/controllers/page_builder/builder_controller.rb:92-150` — capture
  endpoints now require `:raw_html_server` and capture ownership (fixed). **Fixed.**
- `plugins/page_builder/app/controllers/page_builder/workspaces_controller.rb:64-71` —
  collaboration requires `current_user.site_id == Current.site.id` plus admin/manage
  capability; record lookup uses `Current.site` and the workspace is looked up/created with
  `site: Current.site`. **Scoped.**
- `plugins/page_builder/app/services/page_builder/captured_site_importer.rb:15,17,21,25,37,74,135`
  — receives `site:` and performs all page/part/slug queries through it. **Scoped.**
- `app/services/imported_sites/document.rb:35,53` — derives navigation/pages from
  `@page.site`, not a global query. **Scoped.**

### Website import

- `app/models/website_import.rb` — belongs to site, capture directory keyed by generated
  unique `capture_id`; site ownership enforced at all builder/controller entry points.
  **Scoped** (with the capture ownership fix above).
- `app/jobs/website_import_job.rb:16` — loads by internal id and uses the record's own site
  and capture directory. **Safe — internal id.**
- `app/controllers/admin/website_imports_controller.rb` and
  `app/controllers/admin/website_imports/applications_controller.rb` — both rooted at
  `Current.site.website_imports`, now also capability-gated. **Scoped.**

### Jobs

- `app/jobs/publish_scheduled_posts_job.rb:7` — global scheduled-post publishing by design;
  each post is operated on its own site. **Safe — no tenant input.**
- `app/jobs/spam_check_job.rb:8` — internal comment id. **Safe.**
- `app/jobs/sync_theme_repository_job.rb:5-9` — internal source id, requires an active
  platform-admin authorizer; themes are installation-wide by design. **Safe / intentional.**
- `app/jobs/theme_build_job.rb:5-9` — internal site id + installed theme; only queued through
  trusted paths. **Safe.**
- `plugins/multisite/app/jobs/multisite/send_invitation_job.rb:6` — internal invitation id.
  **Safe.**
- `plugins/contact_form/app/jobs/contact_form/notify_admin_job.rb:6` — internal message id.
  **Safe.**
- `plugins/newsletter/app/jobs/newsletter/notify_subscribers_job.rb:6-7` — post id resolved,
  then subscribers filtered by `post.site_id`. **Safe.**
- `plugins/webhooks/app/jobs/webhooks/deliver_job.rb:10` — internal delivery id through its
  endpoint. **Safe.**

### MCP / Agent Access

- `app/services/agent_access/context.rb:12-22` — records resolve through the credential's
  `site.pages`/`site.posts` and Pundit policy scopes. **Scoped.**
- `app/services/agent_access/core_tools.rb:71-78,89-91,102,118,161,175,184,231` — content,
  media and term operations all use `ctx.site` / `ctx.record`; author and featured-image
  lookups are scoped to `ctx.site.users` / `ctx.site.media_items`. **Scoped.**
- `app/services/agent_access/editorial_tools.rb:40-41,55,79,90,97,103` — terms, authors,
  profiles and media scoped to `ctx.site`; counts fixed. **Scoped.**
- `app/services/agent_access/live_plugins.rb:30-73` — plugins/releases resolved through
  `ctx.site.live_plugins` and the plugin's own releases. **Scoped.**
- `app/services/agent_access/settings_tools.rb:7-36` — reads/writes `ctx.site` settings.
  **Scoped.**
- `app/services/agent_access/theme_tools.rb:49-130` — routes through
  `ctx.site.theme_routes`; parts/regions pass `site: ctx.site`; activation/rollback goes
  through `ThemeRuntime::Releases.activate!` with the site. **Scoped.**
- `app/services/agent_access/workspace_tools.rb:27-83` — workspace lookup uses
  `site: ctx.site` / `PageBuilder::Workspace.find_by!(id:, site: ctx.site)`; restore checks
  activity ownership via `ctx.site.agent_activities`. **Scoped.**
- `app/services/agent_access/registry.rb:14,30-38` — filters tools by the credential's site
  capability; blocked capability calls carry the denied message. **Scoped.**
- `lib/inkwell/mcp/tool.rb:24-28` — capability + `mcp_write` filtering for non-read-only
  tools. **Enforcement.**

### Services / theme runtime

- `app/services/theme_runtime/request.rb:159-162` — post/page/author lookups rooted at
  `site`. **Scoped.**
- `app/services/theme_runtime/serializer.rb:42,123-133,165,170-175,188-191` — menus, terms,
  posts, comments and author counts are derived from the passed `site` (author count fixed).
  **Scoped.**
- `app/services/theme_runtime/editable_regions.rb` / `parts.rb` — override lookups use
  `site.theme_region_overrides` / `site.theme_part_overrides`. **Scoped.**
- `app/services/theme_routes/synchronizer.rb` — creates routes on `@site.theme_routes`.
  **Scoped.**
- `app/services/theme_packages/remover.rb:16-28` — intentionally installation-wide: locks all
  sources and sites, refuses while the theme is active on any site, then deletes the shared
  release. Only reachable through the `theme_delete`-gated admin action. **Intentional /
  installation-wide.**

### Plugin controllers

- `plugins/seo/app/controllers/seo/admin_controller.rb:18-20` — `Current.site.pages` /
  `Current.site.posts`. **Scoped.**
- `plugins/contact_form/app/controllers/contact_form/messages_controller.rb:4,8` —
  `ContactForm::Message.where(site: Current.site)`. **Scoped.**
- `plugins/newsletter/app/controllers/newsletter/subscribers_controller.rb:4,8` —
  `Newsletter::Subscriber.where(site: Current.site)`. **Scoped.**
- `plugins/webhooks/app/controllers/webhooks/endpoints_controller.rb:4,13` — create uses
  `Current.site`; destroy uses `where(site_id: Current.site.id).find`. **Scoped.**
- `plugins/ai_writer/app/controllers/ai_writer/*` — all clients/settings/media use
  `Current.site`; client session validation checks both `user_id` and `site_id`
  (`completions_controller.rb:583`). **Scoped.**
- `plugins/image_sources/app/controllers/image_sources/*` — adapters and media sideloading
  use `Current.site`; `Sideload` creates items on `site.media_items` and looks up
  `site.media_items.find_by(source_url:)`. **Scoped.**
- `plugins/meta_capi/app/controllers/meta_capi/*` — pixel settings/events read `Current.site`
  and pass `site.id` into the job. **Scoped.**
- `plugins/multisite/app/controllers/multisite/admin/base_controller.rb:7-11` — platform
  super-admin only; `sites_controller.rb:72,79,92,109` and `site_plugins_controller.rb:58`
  intentionally `Site.find` for platform administration. **Intentional / platform admin.**
- `plugins/multisite/app/controllers/multisite/invitations_controller.rb:8` — lookup by
  random invitation token, then checks the signed-in user's email matches the invitation.
  **Acceptable — token-authenticated.**
- `plugins/multisite/app/controllers/multisite/registrations_controller.rb:38,108,114,157` —
  `User.find_by(email:)` and subdomain/domain existence checks are part of public self-serve
  signup and intentionally global. **Intentional.**
- `plugins/multisite/app/controllers/multisite/admin/site_switcher_controller.rb:7` —
  `current_user.accessible_sites.active.find(params[:site_id])`. **Scoped by user grants.**
- `plugins/multisite/app/controllers/multisite/admin/site_users_controller.rb:18` —
  platform-admin only; intentional global email lookup to add an existing user to a site.
  **Intentional / platform admin.**

## Verification

- `spec/requests/tenant_isolation_spec.rb` — two sites A/B: admin pages/posts/media/menus,
  builder documents and captures, API v1 lists/shows/tokens, MCP tools and credentials,
  cross-site media/term/parent/menu references, and site membership checks.
- `spec/requests/site_capabilities_spec.rb` and `spec/models/site_capabilities_spec.rb` —
  capability tiers, overrides, allow-list, and 403 enforcement across controllers, Builder
  and MCP.

## Residual notes

- Public-facing Active Storage blob URLs use signed IDs; media files themselves are public by
  design. The tenant boundary for media metadata/delivery is `/media/:id/file` and admin/API
  endpoints, which are scoped.
- In a single Rails process, plugins, gems and installed themes remain installation-wide;
  capability tiers restrict who can change them, not what code the process loads. See
  `docs/site-capabilities.md` for the documented limits.
