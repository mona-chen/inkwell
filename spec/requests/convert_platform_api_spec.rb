# frozen_string_literal: true

require "rails_helper"
require_relative "../support/convert_helpers"

RSpec.describe "Convert platform API", type: :request do
  include ConvertSpecHelpers

  around do |example|
    with_env(
      "CONVERT_PLATFORM_SECRET" => ConvertSpecHelpers::PLATFORM_SECRET,
      "CONVERT_URL" => ConvertSpecHelpers::CONVERT_URL,
      "CONVERT_SITES_DOMAIN" => "ruutpages.com"
    ) do
      Current.reset
      example.run
      Current.reset
    end
  end

  describe "feature gating and HMAC signing" do
    it "returns 404 when CONVERT_PLATFORM_SECRET is unset" do
      with_env("CONVERT_PLATFORM_SECRET" => nil) do
        platform_post "/convert/api/sites", provision_payload
        expect(response).to have_http_status(:not_found)
        expect(JSON.parse(response.body)).to include("ok" => false)
      end
    end

    it "accepts a correctly signed request" do
      platform_post "/convert/api/sites", provision_payload
      expect(response).to have_http_status(:created)
    end

    it "rejects a bad signature" do
      platform_post "/convert/api/sites", provision_payload, secret: "wrong-secret"
      expect(response).to have_http_status(:unauthorized)
      expect(JSON.parse(response.body)).to include("ok" => false)
    end

    it "rejects a tampered body" do
      body = provision_payload.to_json
      headers = signed_platform_headers(body)
      post "/convert/api/sites", params: provision_payload.merge("organisation_id" => "99").to_json, headers: headers
      expect(response).to have_http_status(:unauthorized)
    end

    it "rejects timestamps outside the 300 second window" do
      platform_post "/convert/api/sites", provision_payload, timestamp: Time.now.to_i - 301
      expect(response).to have_http_status(:unauthorized)

      platform_post "/convert/api/sites", provision_payload, timestamp: Time.now.to_i + 301
      expect(response).to have_http_status(:unauthorized)

      platform_post "/convert/api/sites", provision_payload, timestamp: Time.now.to_i - 299
      expect(response).to have_http_status(:created)
    end
  end

  describe "POST /convert/api/sites" do
    it "provisions a customer-tier site, owner, membership, and encrypted link" do
      platform_post "/convert/api/sites", provision_payload

      expect(response).to have_http_status(:created)
      json = JSON.parse(response.body)
      expect(json).to include("ok" => true, "domain" => "acme.ruutpages.com")

      site = Site.find(json["site_id"])
      expect(site.name).to eq("Acme")
      expect(site.capability_tier).to eq("customer")
      expect(site.active).to be(true)
      expect(site.plan).to eq("growth")
      expect(json["admin_url"]).to eq("http://acme.ruutpages.com/admin")

      link = site.convert_site_link
      expect(link.organisation_id).to eq("42")
      expect(link.convert_api_key).to eq("rk_live_secret")
      expect(link.site_secret).to eq("a" * 64)
      expect(link.status).to eq("active")
      expect(link.entitlements).to include("max_pages" => 50, "custom_code" => true)

      raw_key = Convert::SiteLink.connection.select_value("SELECT convert_api_key FROM convert_site_links WHERE id = #{link.id}")
      raw_secret = Convert::SiteLink.connection.select_value("SELECT site_secret FROM convert_site_links WHERE id = #{link.id}")
      expect(raw_key).not_to include("rk_live_secret")
      expect(raw_secret).not_to include("a" * 64)

      owner = User.find_by!(email: "owner@acme.test")
      expect(owner.site_id).to eq(site.id)
      expect(owner.accessible_site_ids).to eq([ site.id ])
      expect(owner.manages_site?(site)).to be(true)
      expect(site.user_sites.find_by(user: owner).role).to eq("admin")
      expect(site.capability?(:custom_code)).to be(true)
      expect(site.capability?(:plugin_management)).to be(false)
      expect(site.capability?(:theme_install)).to be(false)
    end

    it "provisions independent owner users when the same email owns two customer sites" do
      platform_post "/convert/api/sites", provision_payload
      expect(response).to have_http_status(:created)
      first_site = Site.find(JSON.parse(response.body)["site_id"])

      platform_post "/convert/api/sites", provision_payload(
        "organisation_id" => "43",
        "organisation_name" => "Beta",
        "subdomain" => "beta",
        "owner" => { "email" => "owner@acme.test", "name" => "Ada Owner" }
      )
      expect(response).to have_http_status(:created)
      second_site = Site.find(JSON.parse(response.body)["site_id"])

      first_owner = first_site.convert_sso_identities.find_by!(email: "owner@acme.test").user
      second_owner = second_site.convert_sso_identities.find_by!(email: "owner@acme.test").user

      expect(first_owner.id).not_to eq(second_owner.id)
      expect(first_owner.accessible_site_ids).to eq([ first_site.id ])
      expect(second_owner.accessible_site_ids).to eq([ second_site.id ])
      expect(second_owner.email).not_to eq("owner@acme.test")
    end

    it "does not reuse a trusted-site admin as a customer owner" do
      trusted_site = Site.create!(name: "Trusted", domain: "trusted.ruutpages.com", capability_tier: "trusted")
      trusted_role = Role.find_or_create_by!(name: "site_owner") do |role|
        role.capabilities = Convert::Roles::CAPABILITIES["site_owner"]
      end
      trusted_admin = User.create!(
        name: "Trusted Admin", email: "trusted-owner@acme.test", password: "password123",
        site: trusted_site, role: trusted_role
      )

      platform_post "/convert/api/sites", provision_payload(
        "organisation_id" => "44",
        "owner" => { "email" => "trusted-owner@acme.test", "name" => "Trusted Admin" }
      )
      expect(response).to have_http_status(:created)
      site = Site.find(JSON.parse(response.body)["site_id"])
      owner = site.convert_sso_identities.find_by!(email: "trusted-owner@acme.test").user

      expect(owner.id).not_to eq(trusted_admin.id)
      expect(owner.email).to eq(Convert::SsoUsers.dedicated_email_for(site, "trusted-owner@acme.test"))
      expect(owner.accessible_site_ids).to eq([ site.id ])
      expect(trusted_admin.user_sites.exists?(site: site)).to be(false)
      expect(trusted_admin.reload.site_id).to eq(trusted_site.id)
    end

    it "inherits active default plugins but never customer-forbidden ones" do
      allowed = InstalledPlugin.find_or_create_by!(slug: "newsletter") { |p| p.name = "Subscribers"; p.version = "1.0" }
      allowed.update!(active: true)
      forbidden = InstalledPlugin.find_or_create_by!(slug: "trusted_only") { |p| p.name = "Trusted only"; p.version = "1.0" }
      forbidden.update!(active: true)
      allow(Inkwell::PluginManager).to receive(:find).and_call_original
      allowed_engine = double(plugin_required_capability: nil)
      forbidden_engine = double(plugin_required_capability: :theme_install)
      allow(Inkwell::PluginManager).to receive(:find).with("newsletter").and_return(allowed_engine)
      allow(Inkwell::PluginManager).to receive(:find).with("trusted_only").and_return(forbidden_engine)

      platform_post "/convert/api/sites", provision_payload
      site = Site.find(JSON.parse(response.body)["site_id"])

      expect(site.plugin_activations.where(installed_plugin_id: allowed.id, active: true)).to exist
      expect(site.plugin_activations.where(installed_plugin_id: forbidden.id)).to be_empty
    end

    it "is idempotent on organisation_id and updates name, entitlements, and keys" do
      platform_post "/convert/api/sites", provision_payload
      first = JSON.parse(response.body)

      platform_post "/convert/api/sites", provision_payload(
        "organisation_name" => "Acme Renamed",
        "subdomain" => "ignored-on-repeat",
        "convert_api_key" => "rk_live_rotated",
        "site_secret" => "c" * 64,
        "entitlements" => { "plan" => "launch", "max_pages" => 10, "custom_code" => false, "custom_domains" => 0 }
      )

      expect(response).to have_http_status(:ok)
      second = JSON.parse(response.body)
      expect(second["site_id"]).to eq(first["site_id"])
      expect(Site.where(subdomain: "acme").count).to eq(1)
      expect(User.where(email: "owner@acme.test").count).to eq(1)
      expect(Convert::SiteLink.where(organisation_id: "42").count).to eq(1)

      site = Site.find(first["site_id"])
      link = site.convert_site_link.reload
      expect(site.reload.name).to eq("Acme Renamed")
      expect(site.domain).to eq("acme.ruutpages.com")
      expect(link.convert_api_key).to eq("rk_live_rotated")
      expect(link.site_secret).to eq("c" * 64)
      expect(link.entitlements).to include("plan" => "launch", "max_pages" => 10, "custom_code" => false)
      expect(site.capability?(:custom_code)).to be(false)
    end

    it "rejects invalid and taken subdomains" do
      platform_post "/convert/api/sites", provision_payload("subdomain" => "-bad-")
      expect(response).to have_http_status(:unprocessable_entity)

      platform_post "/convert/api/sites", provision_payload("subdomain" => "admin")
      expect(response).to have_http_status(:unprocessable_entity)

      Site.create!(name: "Taken", domain: "taken.ruutpages.com", subdomain: "taken")
      platform_post "/convert/api/sites", provision_payload("organisation_id" => "77", "subdomain" => "taken")
      expect(response).to have_http_status(:unprocessable_entity)
      expect(JSON.parse(response.body)["error"]).to include("taken")
    end
  end

  describe "entitlements, status, and rotate" do
    let!(:site) { Site.create!(name: "Acme", domain: "acme.ruutpages.com", subdomain: "acme", capability_tier: "customer") }
    let!(:link) { create_convert_link(site, organisation_id: "42") }

    it "updates entitlements and maps custom_code onto the site capability" do
      platform_put "/convert/api/sites/#{site.id}/entitlements", {
        "entitlements" => { "plan" => "scale", "max_pages" => 200, "custom_domains" => 5, "custom_code" => false, "remove_branding" => true }
      }

      expect(response).to have_http_status(:ok)
      expect(link.reload.entitlements).to include("plan" => "scale", "remove_branding" => true)
      expect(site.reload.plan).to eq("scale")
      expect(site.capability?(:custom_code)).to be(false)
      expect(link.remove_branding?).to be(true)
    end

    it "suspends, deletes, and reactivates the site" do
      platform_put "/convert/api/sites/#{site.id}/status", { "status" => "suspended" }
      expect(response).to have_http_status(:ok)
      expect(link.reload.status).to eq("suspended")
      expect(site.reload.active).to be(true)

      platform_put "/convert/api/sites/#{site.id}/status", { "status" => "deleted" }
      expect(response).to have_http_status(:ok)
      expect(link.reload.status).to eq("deleted")
      expect(site.reload.active).to be(false)

      platform_put "/convert/api/sites/#{site.id}/status", { "status" => "active" }
      expect(response).to have_http_status(:ok)
      expect(link.reload.status).to eq("active")
      expect(site.reload.active).to be(true)
    end

    it "rejects an invalid status and unknown sites" do
      platform_put "/convert/api/sites/#{site.id}/status", { "status" => "paused" }
      expect(response).to have_http_status(:unprocessable_entity)

      platform_put "/convert/api/sites/999_999/entitlements", { "entitlements" => {} }
      expect(response).to have_http_status(:not_found)
    end

    it "rotates the API key and SSO site secret" do
      platform_post "/convert/api/sites/#{site.id}/rotate", {
        "convert_api_key" => "rk_live_rotated", "site_secret" => "d" * 64
      }
      expect(response).to have_http_status(:ok)
      expect(link.reload.convert_api_key).to eq("rk_live_rotated")
      expect(link.site_secret).to eq("d" * 64)
    end
  end
end
