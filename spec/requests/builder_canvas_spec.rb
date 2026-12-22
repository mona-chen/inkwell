require "rails_helper"

RSpec.describe "Builder pages publish on the bare canvas", type: :request do
  let!(:site) { Site.create!(name: "Canvas Co", domain: "canvas.test", active_theme: "default") }
  let!(:role) { Role.create!(name: "admin") }
  let!(:author) { User.create!(name: "Canvas Author", email: "canvas-author@example.test", password: "password123", site: site, role: role) }
  let(:builder_html) { '<!doctype html><html><head></head><body><main class="ink-canvas-root"><section class="ink-el-section"><h2>Launch week</h2></section></main></body></html>' }


  it "renders a builder-only page without theme chrome or theme stylesheets" do
    page = site.pages.create!(title: "Launch", author: author, status: "published", template: "default",
                              content: [{ "type" => "page_builder", "data" => { "html" => builder_html } }])
    get "/pages/#{page.to_param}"
    expect(response).to have_http_status(:ok)
    document = Nokogiri::HTML5.parse(response.body)
    expect(document.at_css("body.ink-canvas-page")).to be_present
    expect(document.at_css("h2").text).to eq("Launch week")
    expect(document.at_css(".publication-header, .publication-footer, .publication-page-head")).to be_nil
    expect(document.at_css('link[href*="public_themes"], link[href*="tailwind"]')).to be_nil
    expect(document.at_css("title").text).to eq("Launch")
  end

  it "keeps theme pages with ordinary blocks inside the theme" do
    page = site.pages.create!(title: "About", author: author, status: "published", template: "default",
                              content: [{ "type" => "paragraph", "data" => { "text" => "Hello" } }])
    get "/pages/#{page.to_param}"
    document = Nokogiri::HTML5.parse(response.body)
    expect(document.at_css("body.ink-canvas-page")).to be_nil
    expect(document.at_css('link[href*="public_themes"]')).to be_present
  end
end
