# Convert Pages plugin

`plugins/convert` turns an Inkwell site into a Convert "Pages" site. Convert remains the
system of record for organisations, people, consent, plans, and billing; Inkwell hosts the
content editor, storage, and public rendering.

The integration is mounted at `/convert`:

- Platform API (signed with Convert's shared secret): `/convert/api/sites`,
  `/convert/api/sites/:site_id/entitlements`, `/convert/api/sites/:site_id/status`,
  `/convert/api/sites/:site_id/rotate`
- SSO from Convert into the editor: `GET /convert/sso?token=...`
- Browser page-event beacon: `POST /convert/events`
- Public Convert form embed script: loaded from the linked Convert site (`{convert_url}/forms/embed.js`)
- Admin connection page: `/convert/settings` (also aliased at `/plugins/convert/settings`)

## Environment

| Variable | Purpose |
| --- | --- |
| `CONVERT_PLATFORM_SECRET` | Shared HMAC secret with Convert (`INKWELL_PLATFORM_SECRET` on Convert). When unset/blank, the platform API returns 404 and the Pages feature is considered off. |
| `CONVERT_URL` | Default Convert base URL (e.g. `https://convert.ruut.chat`) for links that do not carry their own `convert_url`. |
| `CONVERT_SITES_DOMAIN` | Base domain for Convert-provisioned subdomains (`<subdomain>.<CONVERT_SITES_DOMAIN>`). Falls back to the Multisite base domain (`INKWELL_BASE_DOMAIN` or the environment default). |
| `ACTIVE_RECORD_ENCRYPTION_PRIMARY_KEY` | Active Record Encryption primary key for `convert_site_links.convert_api_key` / `site_secret`. Also readable from `credentials.active_record_encryption`. |
| `ACTIVE_RECORD_ENCRYPTION_DETERMINISTIC_KEY` | Active Record Encryption deterministic key (standard Rails configuration). |
| `ACTIVE_RECORD_ENCRYPTION_KEY_DERIVATION_SALT` | Active Record Encryption key derivation salt. |

Development and test default to local encryption keys in
`config/initializers/active_record_encryption.rb` when the env vars/credentials are absent.
Production should configure real keys. The plugin's hooks are gated per site by
`Multisite::PluginGate`. Convert provisioning installs, activates (globally and for the
site in both per-site and global plugin modes), and wires the `convert` and `page_builder`
plugins automatically; for non-Convert installations, activate the `convert` plugin
(`InstalledPlugin`) once.

## Platform API

Every request must include:

- `X-Ruut-Timestamp`: unix seconds (within ±300 seconds of server time)
- `X-Ruut-Signature`: `v1=` + hex HMAC-SHA256 over `"#{timestamp}.#{raw_body}"`

Responses are JSON: `{ "ok": true, ... }` or `{ "ok": false, "error": "..." }`.

### `POST /convert/api/sites`

Provisions a customer-tier Site, its owner User (site-scoped admin membership plus a
per-site `Convert::SsoIdentity` so the same owner email on several customer sites resolves
to independent users), and ensures the `convert` and `page_builder` plugins are installed,
globally active, hooked in the current process, and activated for the new site (so both
per-site and global plugin modes run the Convert public hooks without manual activation).
It also inherits default plugin activations (skipping plugins whose required capability the
customer tier disallows), and stores a `Convert::SiteLink` with encrypted API key/site
secret and an entitlements snapshot. Calls are idempotent on `organisation_id`: repeat calls
update name, entitlements, and keys, repair the required plugin activations, and return the
same site (200 instead of 201).

### `PUT /convert/api/sites/:site_id/entitlements`

Updates the stored entitlements snapshot, applies the `custom_code` entitlement to the
site's `custom_code` capability override, and updates the site plan.

### `PUT /convert/api/sites/:site_id/status`

Accepts `active`, `suspended`, or `deleted`. Suspended links keep the site record but
public pages return a 503 "Site unavailable" page and non-trusted admin access is blocked
with a 403 explanation. Deleted links deactivate the site and are kept for later purge.

### `POST /convert/api/sites/:site_id/rotate`

Replaces `convert_api_key` and/or `site_secret`. Both fields are encrypted at rest.

## Entitlements

Entitlements are stored on `convert_site_links.entitlements` (jsonb). Inkwell enforces:

- `max_pages`: blocks creating pages when the site has reached the limit and blocks
  publishing drafts beyond the published limit. Enforced at the `Page` model boundary so
  admin, Builder save/publish, bulk actions, MCP tools and imports share the same rule.
- `custom_code`: mirrored to `sites.settings["capabilities"]["custom_code"]`, which gates
  Settings custom CSS/scripts, Builder custom CSS/JS, MCP settings/workspace tools.
- `custom_domains`: limits the number of `Multisite::SiteCustomDomain` rows a site can add.
- `remove_branding`: when false/missing, public pages receive a small "Made with Ruut"
  badge via the public document hook.
- `max_funnels`, `monthly_visitors`: stored now for later phases.

## SSO

Convert redirects the browser to the site's own host —
`GET <scheme>://<site domain>/convert/sso?token=<token>` (scheme from `INKWELL_URL`; its
port is kept only when `INKWELL_URL` is localhost/127.0.0.1) — so Inkwell resolves
`Current.site` from the request host and the Devise session cookie plus the `/admin`
redirect stay on that site's host. The token is:

```
token = base64url(payload_json) + "." + base64url(HMAC-SHA256(site_secret, base64url(payload_json)))
```

The payload carries `v`, `site_id`, `org`, `email`, `name`, `role`, `iat`, `exp`, `nonce`,
and `return_to`. Inkwell derives the link from the request host/`Current.site`, verifies
the HMAC with that link's `site_secret` (constant time), requires the payload `site_id` to
match the host site, requires `org` to match the link, enforces `exp - iat <= 120` and a
live expiry, and consumes the nonce once until expiry (Rails.cache / Solid Cache).

### Per-site identities and the trusted-site guard

Identities live in `convert_sso_identities` (`site_id`, lowercased `email` → `user_id`):

- The same Convert email on several customer sites resolves to independent users, each with
  access only to its own site, so `users.email` stays globally unique. Repeat sign-ins reuse
  the same identity and user.
- For a customer site, SSO only ever signs in (or attaches a membership to) a user whose
  home site and every membership are customer-tier, Convert-linked sites and who is not a
  platform admin. An email that belongs to a trusted-tier site member (or to a non-Convert
  site) never signs in as that user: a dedicated per-site user is created instead, with the
  internal login email `convert-<site_id>-<sha256(email)[0,16]>@sso.invalid` and a random
  unusable password. The identity row maps the real Convert email to that dedicated user.
- `admin` maps to a `site_owner` membership and `editor` to an `editor` membership. When the
  user's home site is this site, their global role is synced up or down to match the SSO
  role; platform admins are never modified.
- Successful SSO replaces any previously signed-in user, signs the user in with Devise and
  redirects to a relative `/admin` path (or `/admin` when `return_to` is missing or unsafe).
  Any failure returns a 403 page with a "Return to Convert" link.

### Editor access

`editor` users (Convert-created or otherwise) enter `/admin`, Pages and the Builder through
the existing `edit_pages` capability plus site membership, and can create, edit and publish
pages within the Convert `max_pages` limit. They receive 403 from settings, users, themes
(including theme design/routes/parts), plugins, API tokens/agent credentials, and
`/convert/settings`. Roles without page capabilities (authors, subscribers) and users from
other sites remain outside the admin.

## Visitor identity and page events

Public pages on an active linked site receive:

- A first-party `ink_vt` cookie (random 32 hex, one year, SameSite=Lax, not HttpOnly).
  It is issued server-side and ensured client-side by the visitor script.
- A small visitor script (via the `body_scripts` hook and the public document hook for
  static themes) that sends `POST /convert/events` with `page_viewed` only when
  `ink_vid=1` (set by a successful Convert form submission).

`Convert::EventsController` ignores beacons without `ink_vid=1` or a valid `ink_vt`,
validates the event name (`page_viewed`, `cta_clicked`, `funnel_step_viewed`), derives the
site from `Current.site`, looks up `page_id`/`page_title` within that site, rate limits
per visitor (Rails.cache counter, 60/min), and enqueues `Convert::RelayEventJob`.

The job loads the link by id, verifies it belongs to the site and is active, then POSTs to
`{convert_url}/v1/page_events` with `Authorization: Bearer <convert_api_key>` and 5-second
Net::HTTP timeouts. 5xx responses, timeouts, and network errors retry with polynomial
backoff; 4xx responses and stale/invalid links are discarded.

## Convert form element

The Ink Builder registers a `convert-form` element (props `form_id`, `layout`, optional
`button_text`) with a text input for the Convert form `public_id` and an editor preview
placeholder. Public output is a container with `data-convert-form`, `data-convert-url`,
`data-convert-site-id`, `data-convert-layout`, and optional `data-convert-button-text`.

For linked sites, `Convert::PublicDocument` loads Convert's own embed script once per page
that contains a form container:

```html
<script src="{convert_url}/forms/embed.js" async data-convert-form-script></script>
```

That script owns rendering every Convert block type and submitting to Convert's public
forms API. Submissions send `context` with `visitor_token` (from the `ink_vt` cookie when
it is 32 lowercase hex characters), `site_id`, `page_id`, `url`, `referrer`, and the
`utm_source`/`utm_medium`/`utm_campaign`/`utm_term`/`utm_content` query params, and
successful submissions dispatch `convert:form-submitted` on the container before any
redirect.

The plugin's visitor script listens for `convert:form-submitted` on `document` and sets
`ink_vid=1` (one year, SameSite=Lax, path `/`), which enables page-view beacons. Inkwell no
longer ships a form renderer of its own.

This supersedes Contract §8, which described a plugin-served renderer script and a
separate form config GET; the public output now uses Convert's `/forms/embed.js`.

## Liquid UTM data source

The plugin registers a `utm` data source through the `builder_data_sources` hook with
fields `source`, `medium`, `campaign`, `term`, `content`. `PageBuilder::ContentRenderer`
supports source `resolver` callables (stripped from the editor catalog) and resolves the
UTM values from the current request's `utm_source`, `utm_medium`, `utm_campaign`,
`utm_term`, `utm_content` params (or nested `utm[...]` params), so `{{ utm.source }}` works
on public pages.

## Admin settings

Linked sites get a Convert entry in the Extensions navigation pointing to
`/convert/settings`. The read-only page shows link status, organisation id, site domain,
entitlements, and a "Return to Convert" link; it is hidden from navigation and returns 404
for unlinked sites. Editors receive 403 on this page.

## Tests

```sh
DATABASE_URL=postgres://localhost/inkwell_test_convert RAILS_ENV=test bundle exec rspec \
  spec/requests/convert_platform_api_spec.rb \
  spec/requests/convert_sso_spec.rb \
  spec/requests/convert_editor_access_spec.rb \
  spec/requests/convert_provisioning_public_spec.rb \
  spec/requests/convert_events_spec.rb \
  spec/requests/convert_entitlements_spec.rb \
  spec/requests/convert_public_spec.rb \
  spec/jobs/convert_relay_event_job_spec.rb
```

The specs cover HMAC accept/reject/timestamp windows, provisioning idempotency, customer
tier/owner scoping/plugin inheritance, required plugin activation on freshly provisioned
public pages, SSO valid/expired/bad-signature/reused-nonce/foreign-site/open-redirect,
per-site identities and the trusted-site guard, the site-host SSO flow, editor
allowed/denied paths, entitlement enforcement, suspended/deleted 503 and admin blocking,
events validation/rate limiting/job payloads, and public Convert form/UTM rendering.
