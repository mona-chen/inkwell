require "rails_helper"

RSpec.describe "Site capability tiers", type: :request do
  include Devise::Test::IntegrationHelpers

  let!(:admin_role) { Role.create!(name: "admin") }
  let!(:trusted_site) { Site.create!(name: "Trusted", domain: "trusted.example.com", is_default: true, capability_tier: "trusted") }
  let!(:customer_site) { Site.create!(name: "Customer", domain: "customer.example.com", capability_tier: "customer") }
  let!(:trusted_user) { User.create!(name: "Trusted Admin", email: "trusted-admin@example.test", password: "password123", site: trusted_site, role: admin_role) }
  let!(:customer_user) { User.create!(name: "Customer Admin", email: "customer-admin@example.test", password: "password123", site: customer_site, role: admin_role) }

  def request_as(site, user)
    host! site.domain
    sign_out :user
    sign_in user
    yield
  end

  def mcp_call(site, secret, method, params = {})
    host! site.domain
    headers = {
      "Authorization" => "Bearer #{secret}",
      "Accept" => "application/json, text/event-stream",
      "Content-Type" => "application/json",
      "MCP-Protocol-Version" => "2025-11-25"
    }
    post "/mcp", params: { jsonrpc: "2.0", id: 1, method: method, params: params }.to_json, headers: headers
    response.body.present? ? JSON.parse(response.body) : nil
  end

  def with_theme(slug)
    root = Rails.root.join("app/themes", slug)
    FileUtils.mkdir_p(root.join("public"))
    root.join("theme.json").write(JSON.generate(format: "inkwell-theme-v1", slug: slug, name: slug.titleize, kind: "static", public: "public", routes: { "/" => "index.html" }))
    root.join("public/index.html").write("<h1>#{slug}</h1>")
    yield
  ensure
    FileUtils.rm_rf(root)
  end

  describe "theme capabilities" do
    it "forbids customers from installing themes, repository sources, and GitHub App connections" do
      allow(SyncThemeRepositoryJob).to receive(:perform_later)

      request_as(customer_site, customer_user) do
        post "/admin/themes/import"
        expect(response).to have_http_status(:forbidden)
        expect(response.body).to include("theme install")

        post "/admin/theme_repository_sources", params: { theme_repository_source: { repository: "owner/theme" } }
        expect(response).to have_http_status(:forbidden)

        post "/admin/github_connection/manifest"
        expect(response).to have_http_status(:forbidden)
      end

      request_as(trusted_site, trusted_user) do
        post "/admin/themes/import"
        expect(response).not_to have_http_status(:forbidden)

        post "/admin/theme_repository_sources", params: { theme_repository_source: { repository: "owner/theme" } }
        expect(response).not_to have_http_status(:forbidden)
        expect(trusted_site.theme_repository_sources.count).to eq(1)

        post "/admin/github_connection/manifest"
        expect(response).not_to have_http_status(:forbidden)
      end
    end

    it "forbids customers from deleting installation-wide themes" do
      request_as(customer_site, customer_user) do
        delete "/admin/themes/not-installed"
        expect(response).to have_http_status(:forbidden)
        expect(response.body).to include("theme delete")
      end

      request_as(trusted_site, trusted_user) do
        delete "/admin/themes/not-installed"
        expect(response).not_to have_http_status(:forbidden)
      end
    end

    it "forbids customers from editing theme routes, regions, parts, and design parts" do
      customer_route = customer_site.theme_routes.create!(path: "/about", route_key: "about", theme_release_id: "default", status: "draft")
      trusted_route = trusted_site.theme_routes.create!(path: "/about", route_key: "about", theme_release_id: "default", status: "draft")

      request_as(customer_site, customer_user) do
        patch "/admin/theme_routes/#{customer_route.id}", params: { theme_route: { meta_description: "Hacked" } }
        expect(response).to have_http_status(:forbidden)
        expect(customer_route.reload.meta_description).to be_nil

        patch "/admin/theme_regions/homepage_hero", params: { data: { html: "<h1>Hacked</h1>" } }, as: :json
        expect(response).to have_http_status(:forbidden)

        patch "/admin/theme_parts/header", params: { body: "<header>Hacked</header>" }, as: :json
        expect(response).to have_http_status(:forbidden)

        post "/admin/design/parts/header/edit"
        expect(response).to have_http_status(:forbidden)
        expect(customer_site.pages.where(template_for: "site_header")).to be_empty
      end

      request_as(trusted_site, trusted_user) do
        patch "/admin/theme_routes/#{trusted_route.id}", params: { theme_route: { meta_description: "Updated" } }
        expect(response).not_to have_http_status(:forbidden)
        expect(trusted_route.reload.meta_description).to eq("Updated")

        patch "/admin/theme_regions/homepage_hero", params: { data: { html: "<h1>Updated</h1>" } }, as: :json
        expect(response).not_to have_http_status(:forbidden)

        patch "/admin/theme_parts/header", params: { body: "<header>Updated</header>" }, as: :json
        expect(response).not_to have_http_status(:forbidden)

        post "/admin/design/parts/header/edit"
        expect(response).not_to have_http_status(:forbidden)
        expect(trusted_site.pages.where(template_for: "site_header")).to exist
      end
    end

    it "forbids customers from changing live plugin releases" do
      customer_plugin = customer_site.live_plugins.create!(slug: "chat")
      trusted_plugin = trusted_site.live_plugins.create!(slug: "chat")

      request_as(customer_site, customer_user) do
        patch "/admin/live_plugins/#{customer_plugin.id}", params: { expected_active_release_id: nil, release_id: nil }
        expect(response).to have_http_status(:forbidden)
        expect(response.body).to include("live plugins")
      end

      request_as(trusted_site, trusted_user) do
        patch "/admin/live_plugins/#{trusted_plugin.id}", params: { expected_active_release_id: nil, release_id: nil }
        expect(response).not_to have_http_status(:forbidden)
      end
    end

    it "forbids customers from activating or deactivating installation plugins" do
      request_as(customer_site, customer_user) do
        post "/admin/plugins/unknown_plugin/activate"
        expect(response).to have_http_status(:forbidden)
      end

      request_as(trusted_site, trusted_user) do
        post "/admin/plugins/unknown_plugin/activate"
        expect(response).to have_http_status(:not_found)
      end

      InstalledPlugin.create!(slug: "demo", name: "Demo", version: "1.0.0", active: false)
      request_as(customer_site, customer_user) do
        post "/plugins/multisite/admin/sites/#{customer_site.id}/plugins/demo/activate"
        expect(response).to have_http_status(:forbidden)
      end
      request_as(trusted_site, trusted_user) do
        post "/plugins/multisite/admin/sites/#{trusted_site.id}/plugins/demo/activate"
        expect(response).not_to have_http_status(:forbidden)
      end
    end

    it "restricts customer activation to the theme allow-list" do
      with_theme("limited-theme") do
        request_as(customer_site, customer_user) do
          post "/admin/themes/limited-theme/activate"
          expect(response).to have_http_status(:forbidden)
          expect(response.body).to include("allow-listed")
          expect(customer_site.reload.active_theme).to eq("default")

          post "/admin/themes/mono/activate"
          expect(response).not_to have_http_status(:forbidden)
          expect(customer_site.reload.active_theme).to eq("mono")
        end

        customer_site.set_setting!("customer_theme_allowlist", %w[default limited-theme])
        request_as(customer_site, customer_user) do
          post "/admin/themes/limited-theme/activate"
          expect(response).not_to have_http_status(:forbidden)
          expect(customer_site.reload.active_theme).to eq("limited-theme")
        end

        request_as(trusted_site, trusted_user) do
          post "/admin/themes/limited-theme/activate"
          expect(response).not_to have_http_status(:forbidden)
          expect(trusted_site.reload.active_theme).to eq("limited-theme")
        end

        expect { ThemeRuntime::Releases.activate!(site: customer_site, slug: "default") }.not_to raise_error
        customer_site.set_setting!("previous_theme_release", "limited-theme")
        customer_site.set_setting!("customer_theme_allowlist", %w[default mono])
        expect { ThemeRuntime::Releases.rollback!(site: customer_site) }.to raise_error(ThemeRuntime::Releases::Disallowed)
      end
    end
  end

  describe "raw HTML / website import capability" do
    it "forbids customer website imports, capture reads, and original-import publishing" do
      customer_page = customer_site.pages.create!(
        title: "Imported", author: customer_user, template: "landing", status: "draft",
        original_import_url: "https://example.test/",
        original_import_html: '<html><body><main id="original">Original</main></body></html>'
      )
      import = customer_site.website_imports.create!(user: customer_user, source_url: "https://example.test/", ownership_confirmed: true)

      request_as(customer_site, customer_user) do
        get "/admin/website_imports"
        expect(response).to have_http_status(:forbidden)

        post "/admin/website_imports/#{import.id}/application"
        expect(response).to have_http_status(:forbidden)

        post "/builder/workspace/captures/spec-cap/import", as: :json
        expect(response).to have_http_status(:forbidden)

        get "/builder/workspace/captures/spec-cap", as: :json
        expect(response).to have_http_status(:forbidden)

        post "/builder/publish_original_import", params: { record_type: "page", record_id: customer_page.id }, as: :json
        expect(response).to have_http_status(:forbidden)

        post "/admin/pages/#{customer_page.id}/publish_original_import"
        expect(response).to have_http_status(:forbidden)
        expect(customer_page.reload.status).to eq("draft")
      end

      trusted_import = trusted_site.website_imports.create!(user: trusted_user, source_url: "https://example.test/", ownership_confirmed: true)
      trusted_page = trusted_site.pages.create!(
        title: "Imported", author: trusted_user, template: "landing", status: "draft",
        original_import_url: "https://example.test/",
        original_import_html: '<html><body><main id="original">Original</main></body></html>'
      )

      request_as(trusted_site, trusted_user) do
        get "/admin/website_imports"
        expect(response).to have_http_status(:ok)

        post "/admin/website_imports/#{trusted_import.id}/application"
        expect(response).not_to have_http_status(:forbidden)

        post "/builder/workspace/captures/spec-cap/import", as: :json
        expect(response).to have_http_status(:not_found)

        post "/builder/publish_original_import", params: { record_type: "page", record_id: trusted_page.id }, as: :json
        expect(response).to have_http_status(:ok)
        expect(trusted_page.reload.live_render_mode).to eq("original_import")
      end
    end
  end

  describe "MCP write capability" do
    it "only exposes and runs write tools on trusted sites" do
      _customer_credential, customer_secret = AgentCredential.issue!(site: customer_site, user: customer_user, name: "Customer agent", scopes: AgentCredential::SCOPES)
      _trusted_credential, trust_secret = AgentCredential.issue!(site: trusted_site, user: trusted_user, name: "Trusted agent", scopes: AgentCredential::SCOPES)

      customer_tools = mcp_call(customer_site, customer_secret, "tools/list")
      expect(response).to have_http_status(:ok)
      names = customer_tools.dig("result", "tools").map { |tool| tool["name"] }
      expect(names).to include("inkwell.site", "inkwell.content_read")
      expect(names).not_to include("inkwell.content_create", "inkwell.plugin_stage")

      denied = mcp_call(customer_site, customer_secret, "tools/call", { name: "inkwell.content_create", arguments: { kind: "page", title: "Hacked" } })
      expect(denied.dig("result", "isError")).to be(true)
      expect(denied.dig("result", "content", 0, "text")).to include("mcp write")

      trusted_tools = mcp_call(trusted_site, trust_secret, "tools/list")
      expect(trusted_tools.dig("result", "tools").map { |tool| tool["name"] }).to include("inkwell.content_create")

      created = mcp_call(trusted_site, trust_secret, "tools/call", { name: "inkwell.content_create", arguments: { kind: "page", title: "Allowed" } })
      expect(created.dig("result", "isError")).to be(false)
    end

    it "forbids customers from creating write credentials in the admin UI" do
      request_as(customer_site, customer_user) do
        post "/admin/agent_credentials", params: { name: "Writer", scopes: ["content:write"] }
        expect(response).to have_http_status(:forbidden)
        post "/admin/agent_credentials", params: { name: "Reader", scopes: ["site:read"] }
        expect(response).not_to have_http_status(:forbidden)
        expect(customer_site.agent_credentials.count).to eq(1)
      end

      request_as(trusted_site, trusted_user) do
        post "/admin/agent_credentials", params: { name: "Writer", scopes: ["content:write"] }
        expect(response).not_to have_http_status(:forbidden)
        expect(trusted_site.agent_credentials.count).to eq(1)
      end
    end
  end

  describe "custom code capability" do
    it "is enabled for customer sites by default, unless the site restricts it" do
      request_as(customer_site, customer_user) do
        patch "/admin/settings", params: { settings: { custom_css: "body { color: rebeccapurple; }" } }
        expect(response).not_to have_http_status(:forbidden)
        expect(customer_site.reload.setting("custom_css")).to include("rebeccapurple")
      end

      customer_site.update!(settings: customer_site.settings.merge("capabilities" => { "custom_code" => false }))
      page = customer_site.pages.create!(title: "Page", author: customer_user, template: "default")

      request_as(customer_site, customer_user) do
        patch "/admin/settings", params: { settings: { custom_css: "body { color: red; }" } }
        expect(response).to have_http_status(:forbidden)

        get "/admin/settings", params: { section: "custom_css" }
        expect(response).to have_http_status(:forbidden)

        post "/builder/save", params: { record_type: "page", record_id: page.id, html: "<p>Hi</p>", custom_css: "body{}" }, as: :json
        expect(response).to have_http_status(:forbidden)
      end
      expect(customer_site.reload.setting("custom_css")).not_to include("color: red")
    end

    it "allows a customer override to grant custom_code and a trusted override to restrict it" do
      customer_site.update!(settings: { "capabilities" => { "custom_code" => true } })
      customer_page = customer_site.pages.create!(title: "P", author: customer_user, template: "default")
      request_as(customer_site, customer_user) do
        post "/builder/save", params: { record_type: "page", record_id: customer_page.id, html: "<p>Hi</p>", custom_css: "body{}" }, as: :json
        expect(response).to have_http_status(:ok)
      end

      trusted_site.update!(settings: { "capabilities" => { "custom_code" => false } })
      page = trusted_site.pages.create!(title: "P", author: trusted_user, template: "default")
      request_as(trusted_site, trusted_user) do
        post "/builder/save", params: { record_type: "page", record_id: page.id, html: "<p>Hi</p>", custom_css: "body{}" }, as: :json
        expect(response).to have_http_status(:forbidden)
      end
    end

    it "blocks settings_update and workspace custom code edits over MCP when disabled" do
      trusted_site.update!(settings: { "capabilities" => { "custom_code" => false } })
      InstalledPlugin.find_or_create_by!(slug: "page_builder") { |plugin| plugin.name = "Builder" }.update!(active: true)
      credential, secret = AgentCredential.issue!(site: trusted_site, user: trusted_user, name: "Writer", scopes: AgentCredential::SCOPES)
      page = trusted_site.pages.create!(title: "Styled", author: trusted_user, template: "default")
      workspace = PageBuilder::Workspace.create!(site: trusted_site, record_type: "Page", record_id: page.id, document: {
        "nodes" => {}, "roots" => [], "settings" => {}, "customCss" => "", "customJs" => ""
      })

      settings = mcp_call(trusted_site, secret, "tools/call", { name: "inkwell.settings_read", arguments: {} })
      revision = settings.dig("result", "structuredContent", "revision")
      update = mcp_call(trusted_site, secret, "tools/call", { name: "inkwell.settings_update", arguments: { revision: revision, values: { custom_css: "body{}" } } })
      expect(update.dig("result", "isError")).to be(true)
      expect(update.dig("result", "content", 0, "text")).to include("custom code")

      patch_result = mcp_call(trusted_site, secret, "tools/call", { name: "page_builder.workspace_patch", arguments: {
        kind: "page", id: page.id, revision: workspace.revision,
        operations: [ { "path" => [ "customCss" ], "existed" => true, "before" => "", "value" => "body{}" } ]
      } })
      expect(patch_result.dig("result", "isError")).to be(true)
      expect(patch_result.dig("result", "content", 0, "text")).to include("custom code")
      expect(workspace.reload.document["customCss"]).to eq("")
    end
  end
end
