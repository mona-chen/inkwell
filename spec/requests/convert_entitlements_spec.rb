# frozen_string_literal: true

require "rails_helper"
require_relative "../support/convert_helpers"

RSpec.describe "Convert entitlements and site status", type: :request do
  include ConvertSpecHelpers
  include Devise::Test::IntegrationHelpers

  let!(:owner_role) do
    role = Role.find_or_create_by!(name: "site_owner")
    role.update!(capabilities: Convert::Roles::CAPABILITIES["site_owner"]) if role.capabilities.blank?
    role
  end
  let!(:site) { Site.create!(name: "Acme", domain: "acme.example.com", subdomain: "acme", active_theme: "default", capability_tier: "customer") }
  let!(:owner) { User.create!(name: "Owner", email: "ent-owner@acme.test", password: "password123", site: site, role: owner_role) }

  before { host! site.domain }
  after { Inkwell::Hooks.remove_source!("convert") }

  describe "max_pages" do
    it "blocks creating pages beyond the limit with a clear message" do
      create_convert_link(site, entitlements: { "max_pages" => 1, "custom_code" => false })
      sign_in owner

      post "/admin/pages", params: { page: { title: "First", status: "draft" } }
      expect(response).to redirect_to(edit_admin_page_path(Page.last))

      post "/admin/pages", params: { page: { title: "Second", status: "draft" } }
      expect(response).to have_http_status(:unprocessable_entity)
      expect(response.body).to include("Page limit reached")
      expect(site.pages.count).to eq(1)
    end

    it "blocks publishing beyond the limit from the admin" do
      first = site.pages.create!(title: "One", slug: "one", status: "draft", template: "default", author: owner)
      second = site.pages.create!(title: "Two", slug: "two", status: "draft", template: "default", author: owner)
      create_convert_link(site, entitlements: { "max_pages" => 1, "custom_code" => false })
      sign_in owner

      post "/admin/pages/#{first.id}/publish"
      expect(response).to redirect_to(edit_admin_page_path(first))
      expect(first.reload.status).to eq("published")

      post "/admin/pages/#{second.id}/publish"
      expect(response).to have_http_status(:unprocessable_entity)
      expect(second.reload.status).to eq("draft")
      expect(response.body).to include("Page limit reached")
    end

    it "blocks publishing beyond the limit from the Builder save endpoint" do
      site.pages.create!(title: "Live", slug: "live", status: "published", template: "default", author: owner)
      draft = site.pages.create!(title: "Draft", slug: "draft", status: "draft", template: "default", author: owner)
      create_convert_link(site, entitlements: { "max_pages" => 1, "custom_code" => false })
      sign_in owner

      post "/builder/save", params: {
        record_type: "page", record_id: draft.id,
        html: "<html><body><p>Updated</p></body></html>",
        store: { version: 2, type: "page", settings: { title: "Draft" }, children: [] },
        publish: true
      }, as: :json

      expect(response).to have_http_status(:unprocessable_entity)
      expect(JSON.parse(response.body)["error"]).to include("Page limit reached")
      expect(draft.reload.status).to eq("draft")
    end
  end

  describe "custom_code" do
    it "maps the entitlement to the site capability override and gates Builder custom code" do
      page = site.pages.create!(title: "Draft", slug: "draft", status: "draft", template: "default", author: owner)
      link = create_convert_link(site, entitlements: { "max_pages" => 50, "custom_code" => false })
      expect(site.reload.capability?(:custom_code)).to be(false)
      sign_in owner

      post "/builder/save", params: {
        record_type: "page", record_id: page.id,
        html: "<html><body></body></html>", custom_css: ".x { color: red; }"
      }, as: :json
      expect(response).to have_http_status(:forbidden)
      expect(JSON.parse(response.body)["capability"]).to eq("custom_code")

      link.update!(entitlements: link.entitlements.merge("custom_code" => true))
      expect(site.reload.capability?(:custom_code)).to be(true)

      post "/builder/save", params: {
        record_type: "page", record_id: page.id,
        html: "<html><body></body></html>", custom_css: ".x { color: red; }"
      }, as: :json
      expect(response).to have_http_status(:ok)
    end
  end

  describe "custom_domains" do
    it "enforces the custom domain limit when adding domains" do
      link = create_convert_link(site, entitlements: { "custom_domains" => 0, "custom_code" => false })

      blocked = site.custom_domains.new(domain: "shop.example.org", status: "setup_required")
      expect(blocked).not_to be_valid
      expect(blocked.errors.full_messages.join).to include("Custom domain limit reached")

      link.update!(entitlements: link.entitlements.merge("custom_domains" => 1))
      expect(site.custom_domains.create(domain: "shop.example.org", status: "setup_required")).to be_persisted

      second = site.custom_domains.new(domain: "blog.example.org", status: "setup_required")
      expect(second).not_to be_valid
      expect(second.errors.full_messages.join).to include("Custom domain limit reached")
    end
  end

  describe "branding, suspension, and admin access" do
    it "injects the Made with Ruut badge unless remove_branding is set" do
      enable_convert_plugin!
      link = create_convert_link(site, entitlements: { "remove_branding" => false, "custom_code" => true })

      get "/"
      expect(response).to have_http_status(:ok)
      expect(response.body).to include("Made with <b>Ruut</b>")
      expect(response.body).to include("data-convert-branding")
      expect(response.body).to include("data-convert-visitor")

      link.update!(entitlements: link.entitlements.merge("remove_branding" => true))
      get "/"
      expect(response).to have_http_status(:ok)
      expect(response.body).not_to include("Made with <b>Ruut</b>")
    end

    it "serves a 503 page publicly and blocks non-trusted admins when suspended" do
      link = create_convert_link(site, organisation_id: "42")
      link.update!(status: "suspended")

      get "/"
      expect(response).to have_http_status(:service_unavailable)
      expect(response.body).to include("Site unavailable")

      sign_in owner
      get "/admin"
      expect(response).to have_http_status(:forbidden)
      expect(response.body).to include("Site suspended")

      admin_role = Role.find_or_create_by!(name: "admin")
      admin = User.create!(name: "Platform Admin", email: "platform-admin@acme.test", password: "password123", site: site, role: admin_role)
      sign_out owner
      sign_in admin
      get "/admin"
      expect(response).to have_http_status(:ok)
    end

    it "deactivates the site and returns 503 for deleted links" do
      link = create_convert_link(site, organisation_id: "42")
      Convert::SiteProvisioner.apply_status!(link, "deleted")
      expect(site.reload.active).to be(false)

      get "/"
      expect(response).to have_http_status(:service_unavailable)
      expect(response.body).to include("Site unavailable")

      sign_in owner
      get "/admin"
      expect(response).to have_http_status(:forbidden)
    end
  end
end
