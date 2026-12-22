# frozen_string_literal: true

require "rails_helper"
require_relative "../support/convert_helpers"

RSpec.describe "Convert provisioning public hooks", type: :request do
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

  before do
    Inkwell::Hooks.remove_source!("convert")
    Inkwell::Hooks.remove_source!("page_builder")
    InstalledPlugin.where(slug: %w[convert page_builder]).delete_all
    Thread.current[:multisite_plugin_gate] = {}
  end

  after do
    Inkwell::Hooks.remove_source!("convert")
    Inkwell::Hooks.remove_source!("page_builder")
    Current.reset
  end

  def provision_fresh_site(subdomain:)
    platform_post "/convert/api/sites", provision_payload(
      "organisation_id" => "4242",
      "subdomain" => subdomain,
      "owner" => { "email" => "owner@#{subdomain}.test", "name" => "Fresh Owner" }
    )
    expect(response).to have_http_status(:created)
    Site.find(JSON.parse(response.body)["site_id"])
  end

  it "activates convert and page_builder on a freshly provisioned site and renders public hooks" do
    site = provision_fresh_site(subdomain: "fresh")

    convert_plugin = InstalledPlugin.find_by!(slug: "convert")
    builder_plugin = InstalledPlugin.find_by!(slug: "page_builder")
    expect(convert_plugin.active?).to be(true)
    expect(builder_plugin.active?).to be(true)
    expect(site.plugin_activations.where(installed_plugin_id: convert_plugin.id, active: true)).to exist
    expect(site.plugin_activations.where(installed_plugin_id: builder_plugin.id, active: true)).to exist
    expect(Inkwell::Hooks.listeners_for("convert")[:filters]).not_to be_empty

    owner = site.users.find_by!(email: "owner@fresh.test")
    page = site.pages.create!(
      title: "Fresh Form", slug: "fresh-form", status: "published", template: "default", author: owner,
      content: [ { "type" => "page_builder", "data" => {
        "html" => '<div data-convert-form="form_1"></div><p>{{ utm.source }}</p>'
      } } ]
    )

    host! site.domain
    get "/pages/#{page.slug}", params: { utm_source: "newsletter" }

    expect(response).to have_http_status(:ok)
    expect(response.body).to include("data-convert-visitor")
    expect(response.body).to include("data-convert-branding")
    expect(response.body).to include("Made with <b>Ruut</b>")
    expect(response.body).to include("data-convert-form-script")
    expect(response.body).to include(%(src="#{ConvertSpecHelpers::CONVERT_URL}/forms/embed.js"))
    expect(response.body).to include("newsletter")
    expect(response.headers["Set-Cookie"]).to include("ink_vt=")
  end

  it "repairs a deactivated per-site activation on repeat provisioning" do
    site = provision_fresh_site(subdomain: "repair")
    plugin = InstalledPlugin.find_by!(slug: "convert")
    site.plugin_activations.find_by!(installed_plugin_id: plugin.id).update!(active: false)
    Thread.current[:multisite_plugin_gate] = {}

    host! site.domain
    get "/"
    expect(response).to have_http_status(:ok)
    expect(response.body).not_to include("data-convert-visitor")

    platform_post "/convert/api/sites", provision_payload(
      "organisation_id" => "4242",
      "subdomain" => "repair",
      "owner" => { "email" => "owner@repair.test", "name" => "Fresh Owner" }
    )
    expect(response).to have_http_status(:ok)

    get "/"
    expect(response).to have_http_status(:ok)
    expect(response.body).to include("data-convert-visitor")
    expect(response.body).to include("data-convert-branding")
  end

  it "keeps hooks active for a provisioned site in global plugin mode" do
    site = provision_fresh_site(subdomain: "globalmode")
    site.update!(settings: site.settings.merge(Multisite::PluginGate::MODE_KEY => Multisite::PluginGate::GLOBAL))
    site.plugin_activations.delete_all
    Thread.current[:multisite_plugin_gate] = {}

    host! site.domain
    get "/"

    expect(response).to have_http_status(:ok)
    expect(response.body).to include("data-convert-visitor")
    expect(response.body).to include("data-convert-branding")
  end
end
