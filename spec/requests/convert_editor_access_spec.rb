# frozen_string_literal: true

require "rails_helper"
require_relative "../support/convert_helpers"

RSpec.describe "Convert editor access", type: :request do
  include ConvertSpecHelpers
  include Devise::Test::IntegrationHelpers

  let!(:site) do
    Site.create!(name: "Acme", domain: "acme.example.com", subdomain: "acme", active_theme: "default", capability_tier: "customer")
  end
  let!(:link) { create_convert_link(site, organisation_id: "42", site_secret: "s" * 64) }
  let!(:editor) do
    user = User.create!(name: "Ed Editor", email: "editor@acme.test", password: "password123", site: site, role: Convert::Roles.editor!)
    Multisite::UserSite.create!(user: user, site: site, role: "editor")
    user
  end

  around do |example|
    with_env("CONVERT_URL" => ConvertSpecHelpers::CONVERT_URL) do
      example.run
      Current.reset
    end
  end

  before { host! site.domain }

  it "lets a Convert editor reach /admin, Pages, and the Builder, create/edit/publish within max_pages" do
    sign_in editor

    get "/admin"
    expect(response).to have_http_status(:ok)

    get "/admin/pages"
    expect(response).to have_http_status(:ok)

    get "/admin/pages/new"
    expect(response).to have_http_status(:ok)

    post "/admin/pages", params: { page: { title: "Editor Landing", status: "draft" } }
    page = site.pages.find_by!(title: "Editor Landing")
    expect(response).to redirect_to("/admin/pages/#{page.slug}/edit")
    expect(page.author).to eq(editor)

    get "/admin/pages/#{page.slug}/edit"
    expect(response).to have_http_status(:ok)

    patch "/admin/pages/#{page.slug}", params: { page: { title: "Editor Landing v2" } }
    expect(response).to redirect_to("/admin/pages/#{page.slug}/edit")
    expect(page.reload.title).to eq("Editor Landing v2")

    get "/builder"
    expect(response).to have_http_status(:ok)

    get "/builder/page/#{page.id}"
    expect(response).to have_http_status(:ok)

    post "/builder/save", params: {
      record_type: "page", record_id: page.id,
      html: "<main><h1>Published by editor</h1></main>",
      store: { version: 2, type: "page", settings: { title: "Editor Landing v2" }, children: [] },
      publish: true
    }, as: :json

    expect(response).to have_http_status(:ok)
    expect(page.reload.status).to eq("published")
  end

  it "enforces max_pages for an editor creating and publishing pages" do
    link.update!(entitlements: link.entitlements.merge("max_pages" => 1))
    sign_in editor

    post "/admin/pages", params: { page: { title: "First", status: "draft" } }
    first = site.pages.find_by!(title: "First")
    expect(response).to redirect_to("/admin/pages/#{first.slug}/edit")

    post "/admin/pages", params: { page: { title: "Second", status: "draft" } }
    expect(response).to have_http_status(:unprocessable_entity)
    expect(response.body).to include("Page limit reached")

    post "/admin/pages/#{first.slug}/publish"
    expect(response).to redirect_to("/admin/pages/#{first.slug}/edit")
    expect(first.reload.status).to eq("published")

    link.update!(entitlements: link.entitlements.merge("max_pages" => 2))
    second = site.pages.create!(title: "Second draft", slug: "second-draft", status: "draft", template: "default", author: editor)
    link.update!(entitlements: link.entitlements.merge("max_pages" => 1))
    post "/builder/save", params: {
      record_type: "page", record_id: second.id,
      html: "<main><h1>Over limit</h1></main>",
      store: { version: 2, type: "page", settings: { title: "Second draft" }, children: [] },
      publish: true
    }, as: :json
    expect(response).to have_http_status(:unprocessable_entity)
    expect(JSON.parse(response.body)["error"]).to include("Page limit reached")
    expect(second.reload.status).to eq("draft")
  end

  it "returns 403 for settings, users, themes, plugins, and Convert settings" do
    sign_in editor

    get "/admin/settings"
    expect(response).to have_http_status(:forbidden)

    patch "/admin/settings", params: { settings: { name: "Nope" } }
    expect(response).to have_http_status(:forbidden)

    get "/admin/users"
    expect(response).to have_http_status(:forbidden)

    get "/admin/themes"
    expect(response).to have_http_status(:forbidden)

    get "/admin/plugins"
    expect(response).to have_http_status(:forbidden)

    get "/convert/settings"
    expect(response).to have_http_status(:forbidden)

    post "/admin/api_tokens", params: { name: "Nope" }
    expect(response).to have_http_status(:forbidden)

    post "/admin/agent_credentials", params: { name: "Nope", scopes: [ "site:read" ] }
    expect(response).to have_http_status(:forbidden)
  end

  it "lets an editor who signs in through SSO reach Pages but not settings" do
    get "/convert/sso", params: { token: sso_token(link, site: site, overrides: { "role" => "editor", "email" => "sso-editor@acme.test" }) }
    expect(response).to redirect_to("/admin")

    get "/admin/pages"
    expect(response).to have_http_status(:ok)

    get "/admin/settings"
    expect(response).to have_http_status(:forbidden)
  end

  it "keeps other roles and users from another site out of the admin" do
    author_role = Role.create!(name: "author", capabilities: %w[publish_posts upload_media])
    author = User.create!(name: "Ann Author", email: "author@acme.test", password: "password123", site: site, role: author_role)
    sign_in author

    get "/admin"
    expect(response).to redirect_to("/")

    get "/admin/pages"
    expect(response).to redirect_to("/")

    other_site = Site.create!(name: "Other", domain: "other.example.com", subdomain: "other", active_theme: "default", capability_tier: "customer")
    outsider = User.create!(name: "Out Sider", email: "outsider@other.test", password: "password123", site: other_site, role: Convert::Roles.editor!)
    sign_out :user
    sign_in outsider

    get "/admin"
    expect(response).to redirect_to("/")
  end

  it "denies editors every admin screen that is not on the editor allow-list" do
    sign_in editor

    %w[/admin/posts /admin/menus /admin/widgets /admin/templates /admin/comments
       /admin/taxonomies /admin/theme_repository_sources].each do |path|
      get path
      expect(response).to have_http_status(:forbidden), "expected 403 for #{path}, got #{response.status}"
    end
  end

  it "keeps editors on trusted-tier sites out of the admin entirely" do
    trusted = Site.create!(name: "Blog", domain: "blog.example.com", subdomain: "blog", active_theme: "default", capability_tier: "trusted")
    blog_editor = User.create!(name: "Blog Editor", email: "blog-editor@example.test", password: "password123", site: trusted, role: Convert::Roles.editor!)
    host! trusted.domain
    sign_in blog_editor

    get "/admin"
    expect(response).to redirect_to("/")

    get "/admin/pages"
    expect(response).to redirect_to("/")
  end
end
