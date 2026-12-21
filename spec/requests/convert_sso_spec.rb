# frozen_string_literal: true

require "rails_helper"
require_relative "../support/convert_helpers"

RSpec.describe "Convert SSO", type: :request do
  include ConvertSpecHelpers
  include Devise::Test::IntegrationHelpers

  let!(:site) { Site.create!(name: "Acme", domain: "acme.example.com", subdomain: "acme", active_theme: "default") }
  let!(:link) { create_convert_link(site, organisation_id: "42", site_secret: "s" * 64) }

  around do |example|
    with_env("CONVERT_URL" => ConvertSpecHelpers::CONVERT_URL) do
      example.run
      Current.reset
    end
  end

  before do
    host! site.domain
    cache = ActiveSupport::Cache::MemoryStore.new
    allow(Rails).to receive(:cache).and_return(cache)
  end

  def sso_get(token)
    get "/convert/sso", params: { token: token }
  end

  it "signs in a valid admin token, creates a site-scoped user, and redirects to /admin" do
    token = sso_token(link, site: site, overrides: { "role" => "admin", "name" => "Ada Owner" })

    sso_get(token)

    expect(response).to redirect_to("/admin")
    get "/admin"
    expect(response).to have_http_status(:ok)

    user = User.find_by!(email: "user@acme.test")
    expect(user.name).to eq("Ada Owner")
    expect(user.site_id).to eq(site.id)
    expect(user.accessible_site_ids).to eq([ site.id ])
    expect(user.role.name).to eq("site_owner")
    expect(user.user_sites.find_by(site: site).role).to eq("admin")
    expect(request.env["warden"].user(:user)).to eq(user)
  end

  it "maps other members to the editor role" do
    token = sso_token(link, site: site, overrides: { "role" => "editor", "email" => "editor@acme.test" })

    sso_get(token)

    expect(response).to redirect_to("/admin")
    user = User.find_by!(email: "editor@acme.test")
    expect(user.role.name).to eq("editor")
    expect(user.user_sites.find_by(site: site).role).to eq("editor")
  end

  it "redirects to a safe relative admin return_to" do
    token = sso_token(link, site: site, overrides: { "return_to" => "/admin/pages/12/edit?tab=design" })

    sso_get(token)

    expect(response).to redirect_to("/admin/pages/12/edit?tab=design")
  end

  it "falls back to /admin for open-redirect attempts" do
    [ "https://evil.test/admin", "//evil.test/admin", "/\\evil.test", "/administer", "javascript:alert(1)", " /admin" ].each do |target|
      token = sso_token(link, site: site, overrides: { "return_to" => target })
      sso_get(token)
      expect(response).to redirect_to("/admin"), "expected #{target.inspect} to fall back to /admin"
    end
  end

  it "rejects expired tokens" do
    now = Time.now.to_i
    token = sso_token(link, site: site, overrides: { "iat" => now - 60, "exp" => now - 1 })

    sso_get(token)

    expect(response).to have_http_status(:forbidden)
    expect(response.body).to include("Return to Convert")
    expect(request.env["warden"].user).to be_nil
  end

  it "rejects tokens whose lifetime exceeds 120 seconds" do
    now = Time.now.to_i
    token = sso_token(link, site: site, overrides: { "iat" => now, "exp" => now + 121 })

    sso_get(token)

    expect(response).to have_http_status(:forbidden)
  end

  it "rejects a bad signature" do
    token = sso_token(link, site: site, secret: "wrong-secret")

    sso_get(token)

    expect(response).to have_http_status(:forbidden)
    expect(response.body).to include("Return to Convert")
  end

  it "rejects a reused nonce" do
    token = sso_token(link, site: site)

    sso_get(token)
    expect(response).to redirect_to("/admin")

    sign_out :user
    sso_get(token)

    expect(response).to have_http_status(:forbidden)
    expect(request.env["warden"].user(:user)).to be_nil
  end

  it "rejects tokens for another site on this site's host" do
    other_site = Site.create!(name: "Other", domain: "other.example.com", subdomain: "other", active_theme: "default")
    other_link = create_convert_link(other_site, organisation_id: "43", site_secret: "o" * 64)
    other_token = sso_token(other_link, site: other_site)

    sso_get(other_token)

    expect(response).to have_http_status(:forbidden)
  end

  it "rejects a payload whose site_id does not match the host site" do
    other_site = Site.create!(name: "Other", domain: "other.example.com", subdomain: "other", active_theme: "default")
    token = sso_token(link, site: site, overrides: { "site_id" => other_site.id })

    sso_get(token)

    expect(response).to have_http_status(:forbidden)
  end

  it "rejects a payload whose organisation does not match the link" do
    token = sso_token(link, site: site, overrides: { "org" => "999" })

    sso_get(token)

    expect(response).to have_http_status(:forbidden)
  end

  it "rejects SSO for a suspended site" do
    token = sso_token(link, site: site)
    link.update!(status: "suspended")

    sso_get(token)

    expect(response).to have_http_status(:forbidden)
    expect(response.body).to include("Return to Convert")
  end

  it "does not sign in a user whose email belongs to another site" do
    other_site = Site.create!(name: "Other", domain: "other-user.example.com", subdomain: "other-user", active_theme: "default")
    other_role = Role.find_or_create_by!(name: "editor")
    User.create!(name: "Someone Else", email: "user@acme.test", password: "password123", site: other_site, role: other_role)
    token = sso_token(link, site: site)

    sso_get(token)

    expect(response).to have_http_status(:forbidden)
    expect(request.env["warden"].user(:user)).to be_nil
  end
end
