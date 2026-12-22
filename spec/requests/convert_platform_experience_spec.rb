# frozen_string_literal: true

require "rails_helper"
require_relative "../support/convert_helpers"

RSpec.describe "Ruut platform admin experience", type: :request do
  include ConvertSpecHelpers
  include Devise::Test::IntegrationHelpers

  let!(:site) do
    Site.create!(name: "Acme", domain: "acme.example.com", subdomain: "acme", active_theme: "default", capability_tier: "customer")
  end
  let!(:owner) do
    user = User.create!(name: "Ada Owner", email: "owner@acme.test", password: "password123", site: site, role: Convert::Roles.site_owner!)
    Multisite::UserSite.create!(user: user, site: site, role: "admin")
    user
  end

  around do |example|
    with_env("CONVERT_URL" => ConvertSpecHelpers::CONVERT_URL) do
      example.run
      Current.reset
    end
  end

  before do
    enable_convert_plugin!
    host! site.domain
    sign_in owner
  end

  def builder_client_config
    payload = response.body[/window\.inkBuilderClientConfig = (.+);/, 1]
    expect(payload).to be_present
    JSON.parse(payload)
  end

  context "when the site is linked to Convert" do
    before { create_convert_link(site) }

    it "renders the Pages home with Convert branding instead of the blog overview" do
      get "/admin"

      expect(response).to have_http_status(:ok)
      body = response.body
      expect(body).to include('data-platform="ruut"')
      expect(body).to include("platform_ruut")
      expect(body).to include("Home — Ruut Pages")
      expect(body).to include("Back to Convert")
      expect(body).to include("#{ConvertSpecHelpers::CONVERT_URL}/forms")
      expect(body).to include("Launch checklist")
      expect(body).not_to include("Write a post")
    end

    it "leaves blog and developer areas out of the navigation and the New menu" do
      get "/admin/pages"

      nav = Nokogiri::HTML(response.body).css("#admin-navigation a").map { |a| a["href"] }
      expect(nav).to include("/admin/pages", "/admin/media", "/admin/design", "/admin/settings")
      expect(nav).not_to include("/admin/posts", "/admin/comments", "/admin/users", "/admin/themes", "/admin/plugins")
      expect(response.body).not_to include("New post")
    end

    it "redirects hidden admin areas home with an explanation" do
      %w[/admin/posts /admin/comments /admin/users /admin/themes /admin/plugins /admin/templates].each do |path|
        get path
        expect(response).to redirect_to("/admin"), "expected #{path} to be hidden"
      end
      follow_redirect!
      expect(CGI.unescapeHTML(response.body)).to include("isn't part of Ruut Pages")
    end

    it "answers hidden JSON requests with 404" do
      get "/admin/posts", headers: { "Accept" => "application/json" }
      expect(response).to have_http_status(:not_found)
    end

    it "drops blog and developer settings sections and refuses them by URL" do
      get "/admin/settings"
      expect(response.body).not_to include("section=discussion")
      expect(response.body).not_to include("section=api")

      get "/admin/settings?section=api"
      expect(response).to redirect_to("/admin/settings")
    end

    it "keeps only the design tools a landing page needs" do
      get "/admin/design"
      expect(response.body).to include("Brand &amp; design")
      expect(response.body).not_to include("/admin/themes")
      expect(response.body).not_to include("/admin/templates")
    end

    it "hides blog blocks in the builder client config" do
      page = site.pages.create!(title: "Ruut Landing", template: "default", author: owner)

      get "/builder/page/#{page.id}"

      expect(response).to have_http_status(:ok)
      config = builder_client_config
      expect(config["hiddenArchetypes"]).to eq(%w[blogList blogPost profile])
      expect(config["hiddenElements"]).to eq(%w[query-loop post-content])
      expect(config.dig("convert", "enabled")).to be(true)
      expect(config.dig("convert", "url")).to eq(ConvertSpecHelpers::CONVERT_URL)
    end
  end

  context "when the Convert link is suspended" do
    before { create_convert_link(site, status: "suspended") }

    it "falls back to the standard Inkwell admin" do
      get "/admin/settings"
      expect(response.body).not_to include('data-platform="ruut"')
    end
  end

  context "on a site with no Convert link" do
    it "keeps the standard Inkwell admin and blog tools" do
      get "/admin"
      expect(response.body).not_to include('data-platform="ruut"')
      expect(response.body).not_to include("Back to Convert")

      get "/admin/posts"
      expect(response).to have_http_status(:ok)
    end

    it "leaves the builder's blog blocks visible" do
      page = site.pages.create!(title: "Standard Landing", template: "default", author: owner)

      get "/builder/page/#{page.id}"

      expect(response).to have_http_status(:ok)
      config = builder_client_config
      expect(config).not_to have_key("hiddenArchetypes")
      expect(config).not_to have_key("hiddenElements")
    end
  end
end
