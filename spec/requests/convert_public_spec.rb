# frozen_string_literal: true

require "rails_helper"
require_relative "../support/convert_helpers"

RSpec.describe "Convert public rendering and admin settings", type: :request do
  include ConvertSpecHelpers
  include Devise::Test::IntegrationHelpers

  let!(:owner_role) do
    role = Role.find_or_create_by!(name: "site_owner")
    role.update!(capabilities: Convert::Roles::CAPABILITIES["site_owner"]) if role.capabilities.blank?
    role
  end
  let!(:site) { Site.create!(name: "Acme", domain: "public.example.com", subdomain: "public", active_theme: "default") }
  let!(:owner) { User.create!(name: "Owner", email: "public-owner@acme.test", password: "password123", site: site, role: owner_role) }

  around do |example|
    with_env("CONVERT_URL" => ConvertSpecHelpers::CONVERT_URL) do
      example.run
      Current.reset
    end
  end

  before do
    host! site.domain
    enable_convert_plugin!
  end

  after { Inkwell::Hooks.remove_source!("convert") }

  describe "utm Liquid data source" do
    it "registers the utm source without leaking its resolver to the editor catalog" do
      catalog = PageBuilder::DataSources.catalog
      expect(catalog["sources"]["utm"]["fields"].keys).to contain_exactly("source", "medium", "campaign", "term", "content")
      expect(catalog["sources"]["utm"]).not_to have_key("resolver")
    end

    it "renders {{ utm.* }} from request params on public pages" do
      page = site.pages.create!(
        title: "UTM Page", slug: "utm-page", status: "published", template: "default", author: owner,
        content: [ { "type" => "page_builder", "data" => {
          "html" => "<p>{{ utm.source }}|{{ utm.medium }}|{{ utm.campaign }}|{{ utm.term }}|{{ utm.content }}</p>"
        } } ]
      )

      get "/pages/#{page.slug}", params: {
        utm_source: "newsletter", utm_medium: "email", utm_campaign: "launch",
        utm_term: "pages", utm_content: "hero"
      }

      expect(response).to have_http_status(:ok)
      expect(response.body).to include("newsletter|email|launch|pages|hero")
    end

    it "renders empty values when UTM params are absent" do
      page = site.pages.create!(
        title: "No UTM", slug: "no-utm", status: "published", template: "default", author: owner,
        content: [ { "type" => "page_builder", "data" => { "html" => "<p>{{ utm.source }}</p>" } } ]
      )

      get "/pages/#{page.slug}"

      expect(response).to have_http_status(:ok)
      expect(response.body).to include("<p></p>")
    end
  end

  describe "convert-form public render" do
    before { create_convert_link(site, organisation_id: "42") }

    it "emits the container, current Convert URL, site id, and Convert's embed script once" do
      page = site.pages.create!(
        title: "Form Page", slug: "form-page", status: "published", template: "default", author: owner,
        content: [ { "type" => "page_builder", "data" => {
          "html" => '<div data-convert-form="form_abc" data-convert-url="https://old.example" data-convert-layout="inline" data-convert-button-text="Send"></div>' \
                    '<div data-convert-form="form_def" data-convert-url="https://old.example"></div>'
        } } ]
      )

      get "/pages/#{page.slug}"

      expect(response).to have_http_status(:ok)
      doc = Nokogiri::HTML5.parse(response.body)
      containers = doc.css("[data-convert-form]")
      expect(containers.size).to eq(2)
      expect(containers.map { |node| node["data-convert-form"] }).to eq(%w[form_abc form_def])
      expect(containers.map { |node| node["data-convert-url"] }).to all(eq(ConvertSpecHelpers::CONVERT_URL))
      expect(containers.map { |node| node["data-convert-site-id"] }).to all(eq(site.id.to_s))
      expect(containers.first["data-convert-layout"]).to eq("inline")
      expect(containers.first["data-convert-button-text"]).to eq("Send")

      scripts = doc.css("script[data-convert-form-script]")
      expect(scripts.size).to eq(1)
      expect(scripts.first["src"]).to eq("#{ConvertSpecHelpers::CONVERT_URL}/forms/embed.js")
      expect(scripts.first["async"]).not_to be_nil
      expect(response.body).not_to include("convert_form.js")
      expect(doc.css("script[data-convert-visitor]").size).to eq(1)
      expect(doc.at_css("body")["data-convert-page-id"]).to eq(page.id.to_s)
      expect(doc.at_css("body")["data-convert-page-title"]).to eq("Form Page")
    end

    it "uses the link's Convert URL for the embed script without doubling slashes" do
      Convert::SiteLink.find_by!(site: site).update!(convert_url: "#{ConvertSpecHelpers::CONVERT_URL}/")
      page = site.pages.create!(
        title: "Slash Form", slug: "slash-form", status: "published", template: "default", author: owner,
        content: [ { "type" => "page_builder", "data" => { "html" => '<div data-convert-form="form_abc"></div>' } } ]
      )

      get "/pages/#{page.slug}"

      expect(response).to have_http_status(:ok)
      doc = Nokogiri::HTML5.parse(response.body)
      expect(doc.at_css("script[data-convert-form-script]")["src"]).to eq("#{ConvertSpecHelpers::CONVERT_URL}/forms/embed.js")
    end
  end

  describe "visitor identity script" do
    it "is included on linked active sites, marks submitted forms, and is omitted for unlinked sites" do
      create_convert_link(site, organisation_id: "42")
      get "/"
      expect(response.body).to include("data-convert-visitor")
      expect(response.body).to include("ink_vt")
      expect(response.body).to include("convert:form-submitted")
      expect(response.body).to include("ink_vid")
      set_cookie = response.headers["Set-Cookie"].to_s
      expect(set_cookie).to include("ink_vt=")
      expect(set_cookie).to match(/samesite=lax/i)
      expect(set_cookie).not_to include("httponly")

      unlinked = Site.create!(name: "Unlinked", domain: "unlinked-public.example.com", subdomain: "unlinked-public", active_theme: "default")
      host! unlinked.domain
      get "/"
      expect(response).to have_http_status(:ok)
      expect(response.body).not_to include("data-convert-visitor")
    end
  end

  describe "admin settings and navigation" do
    it "shows plan details, status, what the plan includes, and Return to Convert" do
      link = create_convert_link(site, organisation_id: "42", convert_api_key: "rk_live_site", site_secret: "s" * 64)
      link.update!(entitlements: link.entitlements.merge("max_pages" => 50, "plan" => "growth", "custom_code" => true))
      sign_in owner

      get "/convert/settings"

      expect(response).to have_http_status(:ok)
      expect(response.body).to include("Plan details")
      expect(response.body).to include("Live")
      expect(response.body).to include("Growth")
      expect(response.body).to include("Pages")
      expect(response.body).to include("50")
      expect(response.body).to include("#{ConvertSpecHelpers::CONVERT_URL}/wallet/billing")
      expect(response.body).to include("Return to Convert")
      expect(response.body).to include(ConvertSpecHelpers::CONVERT_URL)
      expect(response.body).not_to include("rk_live_site")
      expect(response.body).not_to include("s" * 64)
    end

    it "returns 404 and hides navigation for unlinked sites" do
      unlinked = Site.create!(name: "Unlinked", domain: "solo.example.com", subdomain: "solo", active_theme: "default")
      unlinked_owner = User.create!(name: "Solo", email: "solo-owner@example.com", password: "password123", site: unlinked, role: owner_role)
      host! unlinked.domain
      sign_in unlinked_owner

      get "/convert/settings"
      expect(response).to have_http_status(:not_found)

      get "/admin"
      expect(response).to have_http_status(:ok)
      expect(response.body).not_to include("/convert/settings")
    end

    it "links linked sites to their plan details from the Pages home, not the sidebar" do
      create_convert_link(site, organisation_id: "42")
      sign_in owner

      get "/admin"

      expect(response).to have_http_status(:ok)
      expect(response.body).to include('href="/convert/settings"')
      nav = Nokogiri::HTML(response.body).css("#admin-navigation a").map { |a| a["href"] }
      expect(nav).not_to include("/convert/settings")
    end
  end
end
