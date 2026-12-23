# frozen_string_literal: true

require "rails_helper"
require Rails.root.join("db/migrate/20261223000003_remove_template_sample_components")

RSpec.describe RemoveTemplateSampleComponents do
  let(:site) { Site.create!(name: "Harbour", domain: "samples.example.com", subdomain: "samples", active_theme: "default") }

  def entry(id, version: 1) = { "id" => id, "name" => id, "version" => version, "tree" => { "type" => "frame" } }

  it "removes only samples nobody changed or placed" do
    unused, changed, placed, drafted, own = "cmp_5cvna6mx", "cmp_7nt7vc9e", "cmp_8hsut1rq", "cmp_8lrcxj1z", "cmp_mine1234"
    site.set_setting!("builder_components", [ entry(unused), entry(changed, version: 2), entry(placed), entry(drafted), entry(own) ].index_by { |item| item["id"] })
    author = User.create!(name: "Ada", email: "samples@example.com", password: "password123", site: site, role: Role.find_or_create_by!(name: "Administrator"))
    block = ->(id) { [ { "type" => "page_builder", "data" => { "store" => { "children" => [ { "settings" => { "componentId" => id } } ] } } } ] }
    site.pages.create!(title: "One", author: author, content: block.(placed), draft_content: block.(drafted))

    ActiveRecord::Migration.suppress_messages { described_class.new.up }

    expect(site.setting("builder_components").keys).to contain_exactly(changed, placed, drafted, own)
  end
end
