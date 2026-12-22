require "rails_helper"

RSpec.describe "Builder site components", type: :request do
  include Devise::Test::IntegrationHelpers
  let!(:site) { Site.create!(name: "Components Co", domain: "components.test") }
  let!(:other_site) { Site.create!(name: "Elsewhere", domain: "elsewhere.test") }
  let!(:role) { Role.create!(name: "admin") }
  let!(:user) { User.create!(name: "Cam", email: "components-cam@example.test", password: "password123", site: site, role: role) }
  let(:tree) { { type: "container", settings: { componentKey: "root", label: "Card" }, styles: { desktop: { base: { padding: "24px" } } }, children: [{ type: "heading", settings: { text: "Hello", componentKey: "k1" }, styles: {} }] } }

  before { sign_in user }

  it "saves a component, bumps its version on every update and lists it for the site" do
    put "/builder/components/cmp_card01", params: { name: "Card", tree: tree }, as: :json
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body.dig("component", "version")).to eq(1)

    put "/builder/components/cmp_card01", params: { name: "Card", tree: tree.deep_merge(styles: { desktop: { base: { padding: "32px" } } }) }, as: :json
    expect(response.parsed_body.dig("component", "version")).to eq(2)

    get "/builder/components"
    components = response.parsed_body["components"]
    expect(components.map { |entry| entry["id"] }).to eq(["cmp_card01"])
    expect(components.first.dig("tree", "styles", "desktop", "base", "padding")).to eq("32px")
    expect(PageBuilder::SiteComponents.new(other_site).all).to be_empty
  end

  it "refuses invalid ids, missing layers and oversized designs" do
    put "/builder/components/not-valid", params: { name: "Card", tree: tree }, as: :json
    expect(response).to have_http_status(:unprocessable_content)

    put "/builder/components/cmp_card02", params: { name: "Card", tree: { settings: {} } }, as: :json
    expect(response).to have_http_status(:unprocessable_content)

    huge = tree.merge(settings: { text: "x" * 300.kilobytes })
    put "/builder/components/cmp_card03", params: { name: "Card", tree: huge }, as: :json
    expect(response).to have_http_status(:unprocessable_content)
    expect(PageBuilder::SiteComponents.new(site).all).to be_empty
  end

  it "deletes a component" do
    PageBuilder::SiteComponents.new(site).upsert("cmp_card04", name: "Card", tree: tree.deep_stringify_keys)
    delete "/builder/components/cmp_card04"
    expect(response).to have_http_status(:no_content)
    expect(PageBuilder::SiteComponents.new(site).find("cmp_card04")).to be_nil
  end

  it "requires a signed-in builder user" do
    sign_out user
    get "/builder/components"
    expect(response).not_to have_http_status(:ok)
  end
end
