require "rails_helper"

RSpec.describe "Tenant isolation between sites", type: :request do
  include Devise::Test::IntegrationHelpers

  let!(:owner_role) do
    Role.create!(
      name: "site_owner",
      capabilities: %w[manage_site manage_users publish_posts edit_others_posts delete_posts edit_pages manage_menus moderate_comments upload_media]
    )
  end
  let!(:site_a) { Site.create!(name: "Site A", domain: "a.example.com", is_default: true, active_theme: "default") }
  let!(:site_b) { Site.create!(name: "Site B", domain: "b.example.com", active_theme: "default") }
  let!(:owner_a) { User.create!(name: "Owner A", email: "owner-a@example.test", password: "password123", site: site_a, role: owner_role) }
  let!(:owner_b) { User.create!(name: "Owner B", email: "owner-b@example.test", password: "password123", site: site_b, role: owner_role) }

  let!(:page_a) { site_a.pages.create!(title: "A Page", slug: "a-page", status: "published", template: "default", author: owner_a) }
  let!(:page_b) { site_b.pages.create!(title: "B Page", slug: "b-page", status: "published", template: "default", author: owner_b) }
  let!(:post_a) { site_a.posts.create!(title: "A Post", slug: "a-post", status: "published", published_at: 1.day.ago, author: owner_a) }
  let!(:post_b) { site_b.posts.create!(title: "B Post", slug: "b-post", status: "published", published_at: 1.day.ago, author: owner_b) }

  let!(:media_a) { create_media(site_a, owner_a, "A Alt", "a.png") }
  let!(:media_b) { create_media(site_b, owner_b, "B Alt", "b.png") }

  let!(:menu_a) do
    site_a.menus.create!(name: "A Header", location: "header").tap do |menu|
      menu.menu_items.create!(label: "A Home", url: "/", position: 0)
    end
  end
  let!(:menu_b) do
    site_b.menus.create!(name: "B Header", location: "header").tap do |menu|
      menu.menu_items.create!(label: "B Home", url: "/", position: 0)
    end
  end
  let!(:item_b) { menu_b.menu_items.first }
  let!(:footer_b) { site_b.menus.create!(name: "B Footer", location: "footer") }
  let!(:term_a) { site_a.terms.create!(name: "A News", taxonomy: "category") }
  let!(:term_b) { site_b.terms.create!(name: "B News", taxonomy: "category") }
  let!(:draft_a) { site_a.posts.create!(title: "A Draft", slug: "a-draft", status: "draft", author: owner_a) }
  let!(:draft_b) { site_b.posts.create!(title: "B Draft", slug: "b-draft", status: "draft", author: owner_b) }

  def create_media(site, user, alt, filename)
    item = site.media_items.new(uploaded_by: user, alt_text: alt)
    item.file.attach(io: StringIO.new(File.binread(Rails.root.join("spec/fixtures/files/test.png"))), filename: filename, content_type: "image/png")
    item.save!
    item
  end

  def mcp_rpc(site, secret, method, params = {})
    host! site.domain
    post "/mcp",
      params: { jsonrpc: "2.0", id: 1, method: method, params: params }.to_json,
      headers: {
        "Authorization" => "Bearer #{secret}",
        "Accept" => "application/json, text/event-stream",
        "Content-Type" => "application/json",
        "MCP-Protocol-Version" => "2025-11-25"
      }
    response.body.present? ? JSON.parse(response.body) : nil
  end

  describe "admin pages and posts" do
    before do
      host! site_a.domain
      sign_in owner_a
    end

    it "cannot read, update, publish, or delete another site's pages" do
      get "/admin/pages/#{page_b.id}/edit"
      expect(response).to have_http_status(:not_found)

      patch "/admin/pages/#{page_b.id}", params: { page: { title: "Hacked" } }
      expect(response).to have_http_status(:not_found)

      delete "/admin/pages/#{page_b.id}"
      expect(response).to have_http_status(:not_found)

      post "/admin/pages/#{page_b.id}/publish"
      expect(response).to have_http_status(:not_found)

      post "/admin/pages/bulk", params: { ids: [ page_b.id ], bulk_action: "trash" }
      expect(response).to have_http_status(:not_found)

      get "/pages/#{page_b.slug}"
      expect(response).to have_http_status(:not_found)

      expect(page_b.reload.title).to eq("B Page")
      expect(page_b.status).to eq("published")
    end

    it "cannot read, update, publish, or delete another site's posts" do
      get "/admin/posts/#{post_b.slug}/edit"
      expect(response).to have_http_status(:not_found)

      patch "/admin/posts/#{post_b.slug}", params: { post: { title: "Hacked" } }
      expect(response).to have_http_status(:not_found)

      delete "/admin/posts/#{post_b.slug}"
      expect(response).to have_http_status(:not_found)

      post "/admin/posts/#{post_b.slug}/publish"
      expect(response).to have_http_status(:not_found)

      post "/admin/posts/bulk", params: { ids: [ post_b.id ], bulk_action: "trash" }
      expect(response).to have_http_status(:not_found)

      get "/posts/#{post_b.slug}"
      expect(response).to have_http_status(:not_found)

      expect(post_b.reload.title).to eq("B Post")
      expect(post_b.status).to eq("published")
    end
  end

  describe "media" do
    before do
      host! site_a.domain
      sign_in owner_a
    end

    it "cannot list, update, delete, or serve another site's media" do
      get "/admin/media", headers: { "Accept" => "application/json" }
      expect(response).to have_http_status(:ok)
      expect(response.parsed_body["media"].map { |item| item["id"] }).to contain_exactly(media_a.id)

      patch "/admin/media/#{media_b.id}", params: { media_item: { alt_text: "Hacked" } }
      expect(response).to have_http_status(:not_found)

      delete "/admin/media/#{media_b.id}"
      expect(response).to have_http_status(:not_found)

      get "/media/#{media_b.id}/file"
      expect(response).to have_http_status(:not_found)

      expect(media_b.reload.alt_text).to eq("B Alt")
    end
  end

  describe "menus" do
    before do
      host! site_a.domain
      sign_in owner_a
    end

    it "cannot read or mutate another site's menus, menu items, or linked pages" do
      get "/admin/menus/#{menu_b.id}"
      expect(response).to have_http_status(:not_found)

      patch "/admin/menus/#{menu_a.id}/menu_items/#{item_b.id}", params: { menu_item: { label: "Hacked" } }
      expect(response).to have_http_status(:not_found)

      delete "/admin/menus/#{menu_a.id}/menu_items/#{item_b.id}"
      expect(response).to have_http_status(:not_found)

      post "/admin/menus/#{menu_a.id}/menu_items", params: { menu_item: { label: "Stolen", page_id: page_b.id } }
      expect(response).to have_http_status(:not_found)

      expect(item_b.reload.label).to eq("B Home")
      expect(menu_a.menu_items.where(label: "Stolen")).to be_empty
    end
  end

  describe "builder documents and captures" do
    before do
      host! site_a.domain
      sign_in owner_a
    end

    it "cannot open or save another site's builder documents" do
      get "/builder/page/#{page_b.id}"
      expect(response).to have_http_status(:not_found)

      post "/builder/save", params: {
        record_type: "page", record_id: page_b.id, html: "<p>Hacked</p>",
        store: { version: 2, type: "page", settings: { title: "Hacked" }, children: [] }
      }, as: :json
      expect(response).to have_http_status(:not_found)

      get "/builder/post/#{post_b.id}"
      expect(response).to have_http_status(:not_found)

      post "/builder/save", params: { record_type: "post", record_id: post_b.id, html: "<p>Hacked</p>" }, as: :json
      expect(response).to have_http_status(:not_found)

      post "/builder/workspace/sync", params: { record_type: "page", record_id: page_b.id, client_id: "editor-outsider-000001" }, as: :json
      expect(response).to have_http_status(:not_found)

      expect(page_b.reload.title).to eq("B Page")
      expect(page_b.content_blocks).to be_empty
      expect(post_b.reload.title).to eq("B Post")
    end

    it "cannot read or import another site's website capture" do
      capture_id = "tenant-b-capture"
      capture_dir = Rails.root.join("tmp", "site-captures", capture_id)
      FileUtils.mkdir_p(capture_dir)
      File.write(capture_dir.join("manifest.json"), JSON.generate(format: "ink-site-capture-v2", source: "https://b.example.com/"))
      File.write(capture_dir.join("site-builder-payload.json"), JSON.generate(format: "ink-builder-site-import-v1", pages: [], source: "https://b.example.com/"))
      site_b.website_imports.create!(user: owner_b, source_url: "https://b.example.com/", ownership_confirmed: true, capture_id: capture_id, status: "ready", mapped_pages: 1)

      get "/builder/workspace/captures", as: :json
      expect(response).to have_http_status(:ok)
      expect(response.parsed_body["captures"].map { |capture| capture["id"] }).not_to include(capture_id)

      get "/builder/workspace/captures/#{capture_id}", as: :json
      expect(response).to have_http_status(:not_found)

      post "/builder/workspace/captures/#{capture_id}/import", as: :json
      expect(response).to have_http_status(:not_found)
    ensure
      FileUtils.rm_rf(capture_dir) if capture_dir
    end
  end

  describe "API v1" do
    it "serves only the resolved site's resources and ignores another site's token" do
      token_b = site_b.api_tokens.create!(name: "B token")

      host! site_a.domain
      get "/api/v1/site"
      expect(response.parsed_body.dig("data", "attributes", "name")).to eq("Site A")

      get "/api/v1/posts"
      expect(response.parsed_body["data"].map { |post| post["attributes"]["slug"] }).to contain_exactly("a-post")

      get "/api/v1/posts", headers: { "Authorization" => "Bearer #{token_b.token}" }
      expect(response.parsed_body["data"].map { |post| post["attributes"]["slug"] }).to contain_exactly("a-post")
      expect(response.parsed_body["data"].map { |post| post["attributes"]["slug"] }).not_to include("a-draft")

      get "/api/v1/posts/#{post_b.slug}"
      expect(response).to have_http_status(:not_found)

      get "/api/v1/pages"
      expect(response.parsed_body["data"].map { |page| page["attributes"]["slug"] }).to contain_exactly("a-page")
      get "/api/v1/pages/#{page_b.slug}"
      expect(response).to have_http_status(:not_found)

      get "/api/v1/media"
      expect(response.parsed_body["data"].map { |item| item["id"].to_i }).to contain_exactly(media_a.id)

      get "/api/v1/taxonomies"
      expect(response.parsed_body["data"].map { |term| term["attributes"]["name"] }).to contain_exactly("A News")

      get "/api/v1/menus"
      expect(response.parsed_body["data"].map { |menu| menu["attributes"]["name"] }).to contain_exactly("A Header")
      get "/api/v1/menus/header"
      expect(response.parsed_body.dig("data", "attributes", "name")).to eq("A Header")
      get "/api/v1/menus/#{footer_b.location}"
      expect(response).to have_http_status(:not_found)

      host! site_b.domain
      get "/api/v1/posts", headers: { "Authorization" => "Bearer #{token_b.token}" }
      slugs = response.parsed_body["data"].map { |post| post["attributes"]["slug"] }
      expect(slugs).to contain_exactly("b-post", "b-draft")
      get "/api/v1/posts/#{post_a.slug}"
      expect(response).to have_http_status(:not_found)
    end
  end

  describe "MCP resources" do
    it "scopes content tools to the credential's site and rejects another site's credential" do
      _credential_a, secret_a = AgentCredential.issue!(site: site_a, user: owner_a, name: "Agent A", scopes: AgentCredential::SCOPES)
      _credential_b, secret_b = AgentCredential.issue!(site: site_b, user: owner_b, name: "Agent B", scopes: AgentCredential::SCOPES)

      listed = mcp_rpc(site_a, secret_a, "tools/call", { name: "inkwell.content_list", arguments: { kind: "post" } })
      ids = listed.dig("result", "structuredContent", "items").map { |item| item["id"] }
      expect(ids).to contain_exactly(post_a.id, draft_a.id)

      version = page_b.updated_at.iso8601(6)
      [
        [ "inkwell.content_read", { kind: "page", id: page_b.id } ],
        [ "inkwell.content_save_draft", { kind: "page", id: page_b.id, version: version, blocks: [] } ],
        [ "inkwell.content_update_metadata", { kind: "page", id: page_b.id, version: version, values: { title: "Hacked" } } ],
        [ "inkwell.content_publish", { kind: "page", id: page_b.id, version: version } ]
      ].each do |name, arguments|
        result = mcp_rpc(site_a, secret_a, "tools/call", { name: name, arguments: arguments })
        expect(result.dig("result", "isError")).to be(true), "#{name} should reject another site's page"
      end
      expect(page_b.reload.title).to eq("B Page")

      mcp_rpc(site_a, secret_b, "tools/call", { name: "inkwell.content_list", arguments: { kind: "post" } })
      expect(response).to have_http_status(:unauthorized)

      mcp_rpc(site_b, secret_a, "tools/call", { name: "inkwell.content_list", arguments: { kind: "post" } })
      expect(response).to have_http_status(:unauthorized)
    end
  end

  describe "cross-site references" do
    it "refuses foreign-site media, terms, parents, and menu links" do
      bad_post = site_a.posts.build(title: "Bad image", author: owner_a, featured_image: media_b)
      expect(bad_post).not_to be_valid
      expect(bad_post.errors[:featured_image]).to be_present

      bad_page = site_a.pages.build(title: "Bad parent", author: owner_a, parent: page_b)
      expect(bad_page).not_to be_valid
      expect(bad_page.errors[:parent]).to be_present

      post_a.term_ids_by_taxonomy = { "category" => [ term_b.id, term_a.id ] }
      expect(post_a.reload.categories).to contain_exactly(term_a)

      bad_item = menu_a.menu_items.build(label: "Foreign link", linkable: page_b)
      expect(bad_item).not_to be_valid
      expect(bad_item.errors[:linkable]).to be_present
    end
  end

  describe "site membership" do
    it "does not let a user of site A enter site B's admin, builder, or onboarding" do
      host! site_b.domain
      sign_in owner_a

      get "/admin/pages"
      expect(response).to have_http_status(:redirect)
      expect(response).not_to redirect_to(admin_pages_path)

      get "/builder"
      expect(response).to have_http_status(:redirect)

      get "/plugins/multisite/onboarding"
      expect(response).to have_http_status(:redirect)
    end
  end
end
