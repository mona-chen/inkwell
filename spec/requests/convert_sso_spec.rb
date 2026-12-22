# frozen_string_literal: true

require "rails_helper"
require_relative "../support/convert_helpers"

RSpec.describe "Convert SSO", type: :request do
  include ConvertSpecHelpers
  include Devise::Test::IntegrationHelpers

  let!(:site) do
    Site.create!(name: "Acme", domain: "acme.example.com", subdomain: "acme", active_theme: "default", capability_tier: "customer")
  end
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

  def identity_user(site, email)
    Convert::SsoIdentity.find_by!(site: site, email: email).user
  end

  def expected_internal_email(site, email)
    "convert-#{site.id}-#{Digest::SHA256.hexdigest(email.downcase)[0, 16]}@sso.invalid"
  end

  it "signs in a valid admin token, creates a site-scoped user, and redirects to /admin" do
    token = sso_token(link, site: site, overrides: { "role" => "admin", "name" => "Ada Owner" })

    sso_get(token)

    expect(response).to redirect_to("/admin")
    get "/admin"
    expect(response).to have_http_status(:ok)

    user = identity_user(site, "user@acme.test")
    expect(user.email).to eq(expected_internal_email(site, "user@acme.test"))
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
    user = identity_user(site, "editor@acme.test")
    expect(user.role.name).to eq("editor")
    expect(user.user_sites.find_by(site: site).role).to eq("editor")
  end

  it "syncs the site role when Convert changes the member between admin and editor" do
    sso_get(sso_token(link, site: site, overrides: { "role" => "admin", "email" => "role-sync@acme.test" }))
    expect(response).to redirect_to("/admin")
    user = identity_user(site, "role-sync@acme.test")
    expect(user.role.name).to eq("site_owner")

    sign_out :user
    sso_get(sso_token(link, site: site, overrides: { "role" => "editor", "email" => "role-sync@acme.test" }))
    expect(response).to redirect_to("/admin")
    user.reload
    expect(user.role.name).to eq("editor")
    expect(user.user_sites.find_by(site: site).role).to eq("editor")
    expect(user.can?(:manage_site)).to be(false)

    get "/admin/settings"
    expect(response).to have_http_status(:forbidden)
    get "/admin/pages"
    expect(response).to have_http_status(:ok)
  end

  it "creates independent per-site users for the same email on two customer sites and reuses them on repeat sign-in" do
    other_site = Site.create!(name: "Other", domain: "other.example.com", subdomain: "other", active_theme: "default", capability_tier: "customer")
    other_link = create_convert_link(other_site, organisation_id: "43", site_secret: "o" * 64)

    sso_get(sso_token(link, site: site, overrides: { "email" => "shared@customer.test", "role" => "admin" }))
    expect(response).to redirect_to("/admin")
    first_user = identity_user(site, "shared@customer.test")
    expect(request.env["warden"].user(:user)).to eq(first_user)
    expect(first_user.accessible_site_ids).to eq([ site.id ])

    sign_out :user
    host! other_site.domain
    sso_get(sso_token(other_link, site: other_site, overrides: { "email" => "shared@customer.test", "role" => "editor" }))
    expect(response).to redirect_to("/admin")
    second_user = identity_user(other_site, "shared@customer.test")
    expect(request.env["warden"].user(:user)).to eq(second_user)
    expect(second_user.accessible_site_ids).to eq([ other_site.id ])

    expect(second_user.id).not_to eq(first_user.id)
    expect(first_user.user_sites.exists?(site: other_site)).to be(false)
    expect(second_user.user_sites.exists?(site: site)).to be(false)

    sign_out :user
    sso_get(sso_token(other_link, site: other_site, overrides: { "email" => "shared@customer.test", "role" => "editor" }))
    expect(response).to redirect_to("/admin")
    expect(request.env["warden"].user(:user)).to eq(second_user)
    expect(Convert::SsoIdentity.where(site: other_site, email: "shared@customer.test").count).to eq(1)
    expect(User.where(site_id: other_site.id).count).to eq(1)
  end

  it "never signs in (or attaches a membership to) a trusted-site admin for a customer token" do
    trusted_site = Site.create!(name: "Trusted", domain: "trusted.example.com", active_theme: "default", capability_tier: "trusted")
    trusted_role = Role.find_or_create_by!(name: "site_owner") do |role|
      role.capabilities = Convert::Roles::CAPABILITIES["site_owner"]
    end
    trusted_admin = User.create!(
      name: "Trusted Admin", email: "trusted-admin@example.test", password: "password123",
      site: trusted_site, role: trusted_role
    )
    token = sso_token(link, site: site, overrides: { "email" => trusted_admin.email, "role" => "admin" })

    # Even if the trusted admin's session was present, SSO must not leave it signed in on
    # the customer site.
    sign_in trusted_admin
    sso_get(token)

    expect(response).to redirect_to("/admin")
    signed_in = request.env["warden"].user(:user)
    expect(signed_in).not_to eq(trusted_admin)
    expect(signed_in.site_id).to eq(site.id)
    expect(signed_in.email).to eq(expected_internal_email(site, trusted_admin.email))
    expect(identity_user(site, trusted_admin.email)).to eq(signed_in)
    expect(trusted_admin.reload.site_id).to eq(trusted_site.id)
    expect(trusted_admin.user_sites.exists?(site: site)).to be(false)
    expect(trusted_admin.accessible_site_ids).to eq([ trusted_site.id ])

    get "/admin"
    expect(response).to have_http_status(:ok)
    expect(request.env["warden"].user(:user)).to eq(signed_in)
  end

  it "replaces an existing trusted-site admin session rather than keeping it active" do
    trusted_site = Site.create!(name: "Trusted", domain: "trusted.example.com", active_theme: "default", capability_tier: "trusted")
    trusted_role = Role.find_or_create_by!(name: "site_owner") do |role|
      role.capabilities = Convert::Roles::CAPABILITIES["site_owner"]
    end
    trusted_admin = User.create!(
      name: "Trusted Admin", email: "existing-trusted@example.test", password: "password123",
      site: trusted_site, role: trusted_role
    )
    sign_in trusted_admin

    sso_get(sso_token(link, site: site, overrides: { "email" => trusted_admin.email, "role" => "editor" }))

    signed_in = request.env["warden"].user(:user)
    expect(signed_in).not_to eq(trusted_admin)
    expect(signed_in.site_id).to eq(site.id)
  end

  it "redispatches sign-in on the site's own host with a session that reaches /admin" do
    token = sso_token(link, site: site, overrides: { "role" => "editor", "email" => "host-flow@acme.test", "return_to" => "/admin/pages" })

    host! "convert.example.com"
    get "https://#{site.domain}/convert/sso", params: { token: token }

    expect(response).to redirect_to("/admin/pages")
    set_cookie = response.headers["Set-Cookie"].to_s
    expect(set_cookie).to include("_inkwell_session=")
    expect(set_cookie).not_to include("convert.example.com")

    host! site.domain
    follow_redirect!
    expect(response).to have_http_status(:ok)
    expect(request.host).to eq(site.domain)
    expect(request.env["warden"].user(:user)).to eq(identity_user(site, "host-flow@acme.test"))

    get "https://#{site.domain}/admin"
    expect(response).to have_http_status(:ok)
  end

  it "redirects to a safe relative admin return_to" do
    token = sso_token(link, site: site, overrides: { "return_to" => "/admin/pages/12/edit?tab=design" })

    sso_get(token)

    expect(response).to redirect_to("/admin/pages/12/edit?tab=design")
  end

  it "opens a page in the Builder, or a funnel, directly" do
    [ "/builder/page/12", "/plugins/funnels", "/plugins/funnels/3" ].each do |target|
      sso_get(sso_token(link, site: site, overrides: { "return_to" => target }))
      expect(response).to redirect_to(target)
    end
  end

  it "falls back to /admin for open-redirect attempts" do
    [ "https://evil.test/admin", "//evil.test/admin", "/\\evil.test", "/administer", "javascript:alert(1)", " /admin", "/builder/save", "/builder/page/1/../../x", "/plugins/other", "/admin/../users" ].each do |target|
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
    other_site = Site.create!(name: "Other", domain: "other.example.com", subdomain: "other", active_theme: "default", capability_tier: "customer")
    other_link = create_convert_link(other_site, organisation_id: "43", site_secret: "o" * 64)
    other_token = sso_token(other_link, site: other_site)

    sso_get(other_token)

    expect(response).to have_http_status(:forbidden)
  end

  it "rejects a payload whose site_id does not match the host site" do
    other_site = Site.create!(name: "Other", domain: "other.example.com", subdomain: "other", active_theme: "default", capability_tier: "customer")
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
end
