# frozen_string_literal: true

require "rails_helper"
require_relative "../support/convert_helpers"

RSpec.describe "Convert form list", type: :request do
  include ConvertSpecHelpers
  include Devise::Test::IntegrationHelpers

  let!(:site) { Site.create!(name: "Harbour", domain: "harbour.example.com", subdomain: "harbour", active_theme: "default", capability_tier: "customer") }
  let!(:editor) { User.create!(name: "Ada", email: "ada@harbour.test", password: "password123", site: site, role: Convert::Roles.editor!) }
  let!(:link) { create_convert_link(site, organisation_id: "42", site_secret: "s" * 64) }
  let(:endpoint) { "#{ConvertSpecHelpers::CONVERT_URL}/v1/page_forms" }

  before do
    Multisite::UserSite.create!(user: editor, site: site, role: "editor")
    enable_convert_plugin!
    host! site.domain
  end
  after { Inkwell::Hooks.remove_source!("convert"); Current.reset }

  def convert_answers(response)
    allow(Net::HTTP).to receive(:start).and_return(response)
  end

  def ok(body)
    Net::HTTPOK.new("1.1", "200", "OK").tap { |response| allow(response).to receive(:body).and_return(body.to_json) }
  end

  it "gives a signed-in editor the forms with links back into Convert" do
    convert_answers(ok(new_path: "/forms/new", forms: [ { id: "frm_1", name: "Waitlist", status: "published", edit_path: "//evil.test" } ]))
    sign_in editor
    get "/convert/forms"

    body = JSON.parse(response.body)
    expect(body["new_url"]).to eq("#{ConvertSpecHelpers::CONVERT_URL}/forms/new")
    expect(body["forms"].first).to include("id" => "frm_1", "edit_url" => "#{ConvertSpecHelpers::CONVERT_URL}/forms")
  end

  it "says so when Convert cannot be reached, and refuses strangers" do
    allow(Net::HTTP).to receive(:start).and_raise(Errno::ECONNREFUSED)
    get "/convert/forms"
    expect(response).to have_http_status(:found)

    sign_in editor
    get "/convert/forms"
    expect(response).to have_http_status(:bad_gateway)
  end
end
