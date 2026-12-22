# frozen_string_literal: true

require "rails_helper"
require_relative "../support/convert_helpers"

RSpec.describe "Convert public pages", type: :request do
  include ConvertSpecHelpers

  around do |example|
    with_env(
      "CONVERT_PLATFORM_SECRET" => ConvertSpecHelpers::PLATFORM_SECRET,
      "CONVERT_URL" => ConvertSpecHelpers::CONVERT_URL,
      "CONVERT_SITES_DOMAIN" => "lvh.me"
    ) do
      Current.reset
      example.run
      Current.reset
    end
  end

  let!(:platform) { Site.create!(name: "Platform Home", domain: "lvh.me", is_default: true, active_theme: "default") }
  let!(:site) { Site.create!(name: "Acme <Studio>", domain: "acme.lvh.me", subdomain: "acme", active_theme: "default") }
  let(:author) { User.create!(name: "Ada", email: "ada@acme.test", password: "password-123", site: site, role: Role.create!(name: "admin")) }

  before do
    enable_convert_plugin!
    Thread.current[:multisite_plugin_gate] = {}
    create_convert_link(site)
  end

  after { Inkwell::Hooks.remove_source!("convert") }

  describe "the homepage of a Convert site" do
    before { host! "acme.lvh.me" }

    it "shows a coming soon page instead of the blog theme" do
      get "/"
      expect(response).to have_http_status(:ok)
      expect(response.body).to include("Coming soon", "Acme &lt;Studio&gt;", "noindex", "data-convert-branding")
      expect(response.body).not_to include("RSS")
      expect(response.body).not_to include("publication-")
    end

    it "gives way to a published homepage" do
      page = site.pages.create!(title: "Welcome in", slug: "welcome", status: "published", template: "default", author: author)
      site.set_setting!("show_on_front", "page")
      site.set_setting!("page_on_front", page.id)
      get "/"
      expect(response.body).to include("Welcome in")
      expect(response.body).not_to include("Coming soon")
    end

    it "gives way to published posts" do
      site.posts.create!(title: "First post", slug: "first", status: "published", published_at: 1.hour.ago, author: author)
      get "/"
      expect(response.body).to include("First post")
      expect(response.body).not_to include("Coming soon")
    end

    it "shows a plain not found page for a missing page" do
      get "/pages/nope"
      expect(response).to have_http_status(:not_found)
      expect(response.body).to include("Page not found", "Go to the homepage")
      expect(response.body).not_to include("journal")
    end
  end

  it "leaves ordinary sites on their theme" do
    host! "lvh.me"
    get "/"
    expect(response.body).to include("publication-")
    expect(response.body).not_to include("Coming soon")
  end

  describe "addresses nobody has claimed" do
    before { host! "nobody.lvh.me" }

    it "answers 404 on every path instead of showing the platform" do
      [ "/", "/users/sign_in", "/admin" ].each do |path|
        get path
        expect(response).to have_http_status(:not_found)
        expect(response.body).to include("Site not found", "nobody.lvh.me")
        expect(response.body).not_to include("Platform Home")
      end
    end

    it "still serves a claimed custom domain under the same base" do
      Multisite::SiteCustomDomain.create!(site: site, domain: "nobody.lvh.me", status: "active")
      get "/"
      expect(response.body).to include("Coming soon")
    end

    it "does nothing when no customer sites domain is configured" do
      with_env("CONVERT_SITES_DOMAIN" => nil) { get "/" }
      expect(response).to have_http_status(:ok)
      expect(response.body).to include("Platform Home")
    end
  end
end
