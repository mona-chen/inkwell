# frozen_string_literal: true

require "rails_helper"

RSpec.describe PageTemplates do
  let(:site) { Site.create!(name: "Harbour", domain: "templates.example.com", subdomain: "templates", active_theme: "default") }

  before { InstalledPlugin.find_or_create_by!(slug: "page_builder") { |plugin| plugin.name = "Page Builder" }.update!(active: true) }

  def with_forms!
    lead = PageStarters::Starter.new(key: "lead")
    allow(PageStarters).to receive(:find).and_call_original
    allow(PageStarters).to receive(:find).with(site, "lead").and_return(lead)
  end

  it "ships every design with a preview, and nothing from the site it was made on" do
    [ false, true ].each do |forms|
      with_forms! if forms
      described_class.all.each do |template|
        data = described_class.blocks(template, site: site, title: "Mine").first["data"]
        expect(Rails.public_path.join(template.preview.delete_prefix("/"))).to exist
        expect(data["store"]["children"]).to be_present
        expect(data["store"]["settings"]["title"]).to eq("Mine")
        expect(data.to_json).not_to match(/localhost|frm_|#next|cmp_/)
      end
    end
  end

  it "asks for sign-ups with a form only where the site has forms" do
    guide = described_class.find("guide")
    expect(described_class.blocks(guide, site: site, title: "A").to_json).to include("mailto:")
    with_forms!
    expect(described_class.blocks(guide, site: site, title: "A").first["data"]["store"].to_json).to include(%("type":"convert-form"))
  end

  it "points next buttons at the next page" do
    data = described_class.blocks(described_class.find("low-light"), site: site, title: "A", next_url: "/pages/order").first["data"]
    expect(data["html"]).to include(%(href="/pages/order"))
    expect(data["store"].to_json).to include(%("url":"/pages/order"))
  end

  it "offers nothing without the Builder" do
    InstalledPlugin.where(slug: "page_builder").update_all(active: false)
    expect(described_class.all).to be_empty
    expect(described_class.find("guide")).to be_nil
  end
end
