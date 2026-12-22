# frozen_string_literal: true

require "rails_helper"
require_relative "../support/convert_helpers"

RSpec.describe "New page flow", type: :request do
  include ConvertSpecHelpers
  include Devise::Test::IntegrationHelpers

  let!(:site) { Site.create!(name: "Harbour", domain: "harbour.example.com", subdomain: "harbour", active_theme: "default") }
  let!(:admin) { User.create!(name: "Ada", email: "ada@harbour.test", password: "password123", site: site, role: Role.find_or_create_by!(name: "admin")) }

  before do
    InstalledPlugin.find_or_create_by!(slug: "page_builder") { |plugin| plugin.name = "Page Builder" }.update!(active: true)
    host! site.domain
    sign_in admin
  end

  after do
    Inkwell::Hooks.remove_source!("convert")
    Current.reset
  end

  it "asks what to make and opens the choice in the Builder as a draft" do
    get "/admin/pages/new"
    expect(response.body).to include("Landing page", "Blank page", "Text page")
    expect(response.body).not_to include("Lead capture")

    post "/admin/pages/start", params: { title: "Spring launch", starter: "landing" }
    page = site.pages.find_by!(title: "Spring launch")
    expect(page).to have_attributes(status: "draft", author: admin)
    expect(response).to redirect_to("/builder/page/#{page.id}?start=landing")

    post "/admin/pages/start", params: { title: "", starter: "blank" }
    expect(response).to redirect_to("/builder/page/#{site.pages.find_by!(title: "Untitled page").id}")
  end

  it "creates a designed page from a template, ready to edit" do
    get "/admin/pages/new"
    expect(response.body).to include("Ready-made designs", "/page_template_previews/guide.webp")

    post "/admin/pages/start", params: { title: "Oil", template: "low-light" }
    page = site.pages.find_by!(title: "Oil")
    expect(response).to redirect_to("/builder/page/#{page.id}")
    expect(page.draft_content.first["data"]["store"]["settings"]["title"]).to eq("Oil")
    expect(page).to have_attributes(status: "draft", content_blocks: [])

    expect { post "/admin/pages/start", params: { template: "nope" } }.not_to change(Page, :count)
    expect(response).to redirect_to("/admin/pages/new")
  end

  it "refuses an unknown starting point and keeps the text editor reachable" do
    expect { post "/admin/pages/start", params: { starter: "nope" } }.not_to change(Page, :count)
    expect(response).to redirect_to("/admin/pages/new")

    get "/admin/pages/new", params: { editor: "text" }
    expect(response.body).to include("page[title]")
  end

  it "sends empty pages from the list to the Builder, and written pages to the text editor" do
    # What the text editor saves for a page nobody wrote on.
    blank = site.pages.create!(title: "Empty", author: admin, status: "draft", draft_content: [ { "type" => "paragraph", "data" => { "text" => "<br>&nbsp;" } } ])
    written = site.pages.create!(title: "Terms", author: admin, status: "draft", content: [ { "type" => "paragraph", "data" => { "text" => "Hi" } } ])
    get "/admin/pages"
    expect(response.body).to include("/builder/page/#{blank.id}", "/admin/pages/#{written.slug}/edit")
    expect(response.body).not_to include("/builder/page/#{written.id}")
  end

  it "returns from the Builder to where the page was opened, never off-site" do
    page = site.pages.create!(title: "Step", author: admin, status: "draft")
    get "/builder/page/#{page.id}", params: { from: "/plugins/funnels/7" }
    expect(response.body).to include("Back to the funnel", %("/plugins/funnels/7"))
    get "/builder/page/#{page.id}", params: { from: "https://evil.test/plugins/funnels/7" }
    expect(response.body).to include("Back to Pages")
    expect(response.body).not_to include("evil.test")
  end

  it "lists pages to Convert over the signed platform API, with where to edit each" do
    enable_convert_plugin!
    create_convert_link(site, organisation_id: "42", site_secret: "s" * 64)
    blank = site.pages.create!(title: "Empty", author: admin, status: "draft")
    written = site.pages.create!(title: "Terms", author: admin, status: "published", content: [ { "type" => "paragraph", "data" => { "text" => "Hi" } } ])
    with_env("CONVERT_PLATFORM_SECRET" => platform_secret) { platform_post("/convert/api/sites/#{site.id}/pages", {}) }

    body = JSON.parse(response.body)
    expect(body["total"]).to eq(2)
    expect(body["pages"].to_h { |page| [ page["title"], page["edit_path"] ] }).to eq(
      "Empty" => "/builder/page/#{blank.id}", "Terms" => "/admin/pages/#{written.slug}/edit"
    )
    blank.update!(draft_content: [ { "type" => "page_builder", "data" => { "html" => "<p>x</p>", "store" => { "children" => [
      { "type" => "container", "settings" => { "role" => "nav" } }, { "type" => "section", "settings" => { "label" => "Hero" } }, { "type" => "frame", "settings" => {} }
    ] } } } ])
    with_env("CONVERT_PLATFORM_SECRET" => platform_secret) { platform_post("/convert/api/sites/#{site.id}/pages", {}) }
    expect(JSON.parse(response.body)["pages"].find { |page| page["title"] == "Empty" }["outline"]).to eq(%w[nav hero text])

    post "/convert/api/sites/#{site.id}/pages", params: "{}", headers: { "CONTENT_TYPE" => "application/json" }
    expect(response.status).to be_in([ 401, 404 ])
  end

  it "offers lead capture, and not the text editor, on a Convert site" do
    site.update!(capability_tier: "customer")
    enable_convert_plugin!
    with_env("CONVERT_URL" => ConvertSpecHelpers::CONVERT_URL) do
      create_convert_link(site, organisation_id: "42", site_secret: "s" * 64)
      get "/admin/pages/new"
    end
    expect(response.body).to include("Lead capture")
    expect(response.body).not_to include("Text page")
  end
end
