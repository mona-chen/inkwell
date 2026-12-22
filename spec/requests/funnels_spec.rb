# frozen_string_literal: true

require "rails_helper"
require_relative "../support/convert_helpers"

RSpec.describe "Funnels", type: :request do
  include ConvertSpecHelpers
  include Devise::Test::IntegrationHelpers

  let!(:site) { Site.create!(name: "Acme", domain: "funnels.example.com", subdomain: "funnels", active_theme: "default") }
  let(:role) { Role.find_or_create_by!(name: "admin") }
  let!(:owner) { User.create!(name: "Owner", email: "funnel-owner@acme.test", password: "password123", site: site, role: role) }
  let(:token) { "c" * 32 }

  def page!(title, status: "published")
    site.pages.create!(title: title, status: status, template: "default", author: owner)
  end

  def enable_funnels!
    InstalledPlugin.find_or_create_by!(slug: "funnels") { |plugin| plugin.name = "Funnels"; plugin.version = "1.0.0" }.update!(active: true)
    Inkwell::Hooks.remove_source!("funnels")
    Funnels::Engine.instance.on_activate
  end

  def track(step, converted: false, visitor: token)
    post "/plugins/funnels/track", params: { step_id: step.id, converted: converted }.to_json,
      headers: { "CONTENT_TYPE" => "application/json", "Cookie" => "ink_vt=#{visitor}" }
  end

  before do
    host! site.domain
    allow(Rails).to receive(:cache).and_return(ActiveSupport::Cache::MemoryStore.new)
    enable_funnels!
  end

  after { Inkwell::Hooks.remove_source!("funnels") }

  describe "admin" do
    before { sign_in owner }

    it "creates a funnel from a template with a draft page per step" do
      post "/plugins/funnels", params: { name: "Spring sale", template: "sales" }
      funnel = Funnels::Funnel.find_by!(name: "Spring sale")
      expect(response).to redirect_to("/plugins/funnels/#{funnel.id}")
      expect(funnel.steps.map(&:name)).to eq(["Sales page", "Checkout", "Thank you"])
      expect(funnel.steps.map(&:position)).to eq([1, 2, 3])
      expect(funnel.steps.map { |step| step.page.status }.uniq).to eq(["draft"])
      expect(funnel.steps.first.page.site).to eq(site)
    end

    it "fills each step with a finished page, and links the pages in order" do
      InstalledPlugin.find_or_create_by!(slug: "page_builder") { |plugin| plugin.name = "Page Builder" }.update!(active: true)
      post "/plugins/funnels", params: { name: "Oil launch", template: "sales" }
      sales, checkout, thanks = Funnels::Funnel.find_by!(name: "Oil launch").steps.map(&:page)
      html = ->(page) { page.draft_content.first["data"]["html"] }

      expect(html[sales]).to include(%(href="#{checkout.url}"), "Low Light")
      # Paying happens elsewhere: the order page must never lead to "thank you" by itself.
      expect(html[checkout]).to include("Pay $38")
      expect(html[checkout]).not_to include(thanks.url)
      expect(html[thanks]).to include("Your order is in")
      expect([ sales, checkout, thanks ].map(&:content_blocks)).to all(be_empty)
    end

    it "lists and shows funnels, and adds, moves and removes steps" do
      funnel = Funnels::Funnel.create!(site: site, name: "Webinar")
      get "/plugins/funnels?new=1"
      dialog = Nokogiri::HTML5(response.body).at_css("#new-funnel-dialog")
      expect(dialog["data-ink-dialog-open-value"]).to be_in([ "", "true" ])
      get "/plugins/funnels"
      expect(response).to have_http_status(:ok)
      expect(response.body).to include("Webinar")

      existing = page!("Existing landing")
      post "/plugins/funnels/#{funnel.id}/steps", params: { name: "Register", kind: "optin", page_id: existing.id }
      post "/plugins/funnels/#{funnel.id}/steps", params: { name: "Confirmed", kind: "thank_you", page_id: "new" }
      expect(funnel.steps.reload.map(&:name)).to eq(["Register", "Confirmed"])
      expect(funnel.steps.last.page.title).to eq("Webinar · Confirmed")

      patch "/plugins/funnels/#{funnel.id}/steps/#{funnel.steps.last.id}/move", params: { direction: "up" }
      expect(funnel.steps.reload.map(&:name)).to eq(["Confirmed", "Register"])

      get "/plugins/funnels/#{funnel.id}"
      expect(response).to have_http_status(:ok)
      expect(response.body).to include("fnl-step", "Open in Builder")

      delete "/plugins/funnels/#{funnel.id}/steps/#{funnel.steps.first.id}"
      expect(funnel.steps.reload.map { |step| [step.name, step.position] }).to eq([["Register", 1]])
      expect(Page.exists?(existing.id)).to be(true)
    end

    it "refuses a page that already belongs to a funnel, or to another site" do
      funnel = Funnels::Funnel.create!(site: site, name: "A")
      page = page!("Shared")
      funnel.steps.create!(name: "One", page: page)
      other = Funnels::Funnel.create!(site: site, name: "B")
      expect { other.steps.create!(name: "Two", page: page) }.to raise_error(ActiveRecord::RecordInvalid)

      foreign_site = Site.create!(name: "Other", domain: "other-funnels.example.com", subdomain: "other-funnels")
      foreign_owner = User.create!(name: "O", email: "o-funnels@acme.test", password: "password123", site: foreign_site, role: role)
      foreign = foreign_site.pages.create!(title: "Foreign", template: "default", author: foreign_owner)
      post "/plugins/funnels/#{other.id}/steps", params: { name: "Two", page_id: foreign.id }
      expect(other.steps.reload).to be_empty
    end

    it "does not go live without steps, and never reaches another site's funnel" do
      funnel = Funnels::Funnel.create!(site: site, name: "Empty")
      patch "/plugins/funnels/#{funnel.id}", params: { status: "live" }
      expect(funnel.reload.status).to eq("draft")

      foreign_site = Site.create!(name: "Other", domain: "other2-funnels.example.com", subdomain: "other2-funnels")
      foreign = Funnels::Funnel.create!(site: foreign_site, name: "Theirs")
      get "/plugins/funnels/#{foreign.id}"
      expect(response).to have_http_status(:not_found)
    end
  end

  describe "public pages" do
    let!(:optin) { page!("Join") }
    let!(:thanks) { page!("Thanks") }
    let!(:funnel) do
      Funnels::Funnel.create!(site: site, name: "Waitlist", status: "live").tap do |f|
        f.steps.create!(name: "Join", kind: "optin", page: optin)
        f.steps.create!(name: "Thanks", kind: "thank_you", page: thanks)
      end
    end

    it "adds the funnel script with the next step's address to a live funnel page" do
      get "/pages/#{optin.slug}"
      expect(response.body).to include("data-funnel-script", %("next":"/pages/#{thanks.slug}"), "convert:form-submitted")

      get "/pages/#{thanks.slug}"
      expect(response.body).to include("data-funnel-script", %("next":null))
    end

    it "leaves pages alone when the funnel is a draft" do
      funnel.update!(status: "draft")
      get "/pages/#{optin.slug}"
      expect(response.body).not_to include("data-funnel-script")
    end

    it "records one visit per visitor per step and conversions, and computes stats" do
      step1, step2 = funnel.steps.to_a
      track(step1)
      track(step1)
      track(step1, visitor: "d" * 32)
      track(step1, converted: true)
      track(step2)
      expect(response).to have_http_status(:accepted)

      expect(Funnels::Visit.where(step: step1).count).to eq(2)
      stats = Funnels::Stats.new(funnel.reload, period: "all")
      expect(stats.rows.map { |row| [row.visitors, row.continued] }).to eq([[2, 1], [1, 0]])
      expect(stats.entry_visitors).to eq(2)
      expect(stats.completed).to eq(1)
      expect(stats.conversion_rate).to eq(0.5)
    end

    it "ignores beacons without a visitor, for draft funnels, or for other sites' steps" do
      step = funnel.steps.first
      post "/plugins/funnels/track", params: { step_id: step.id }.to_json, headers: { "CONTENT_TYPE" => "application/json" }
      funnel.update!(status: "draft")
      track(step)
      funnel.update!(status: "live")
      host! "other3-funnels.example.com"
      Site.create!(name: "Other", domain: "other3-funnels.example.com", subdomain: "other3-funnels")
      track(step)
      expect(Funnels::Visit.count).to eq(0)
    end
  end

  describe "with Convert" do
    let!(:link) { create_convert_link(site) }
    let!(:optin) { page!("Join") }
    let!(:funnel) do
      Funnels::Funnel.create!(site: site, name: "Waitlist", status: "live").tap { |f| f.steps.create!(name: "Join", kind: "optin", page: optin) }
    end

    before { enable_convert_plugin! }
    after { Inkwell::Hooks.remove_source!("convert") }

    it "relays funnel_step_viewed for identified visitors only, once per step" do
      step = funnel.steps.first
      expect(Convert::RelayEventJob).to receive(:perform_later).once do |site_id, link_id, event|
        expect([site_id, link_id]).to eq([site.id, link.id])
        expect(event["event"]).to eq("funnel_step_viewed")
        expect(event["properties"]).to include("funnel_id" => funnel.id, "funnel_name" => "Waitlist", "step" => 1, "step_name" => "Join", "page_id" => optin.id)
      end

      post "/plugins/funnels/track", params: { step_id: step.id }.to_json,
        headers: { "CONTENT_TYPE" => "application/json", "Cookie" => "ink_vt=#{"e" * 32}" }
      post "/plugins/funnels/track", params: { step_id: step.id }.to_json,
        headers: { "CONTENT_TYPE" => "application/json", "Cookie" => "ink_vt=#{token}; ink_vid=1" }
      post "/plugins/funnels/track", params: { step_id: step.id }.to_json,
        headers: { "CONTENT_TYPE" => "application/json", "Cookie" => "ink_vt=#{token}; ink_vid=1" }
    end

    it "lists funnels to Convert over the signed platform API" do
      with_env("CONVERT_PLATFORM_SECRET" => platform_secret) do
        platform_post("/convert/api/sites/#{site.id}/funnels", {})
      end
      expect(response).to have_http_status(:ok)
      body = JSON.parse(response.body)
      expect(body["funnels"]).to eq([{ "id" => funnel.id, "name" => "Waitlist", "status" => "live", "steps" => [{ "position" => 1, "name" => "Join", "kind" => "optin" }] }])

      post "/convert/api/sites/#{site.id}/funnels", params: "{}", headers: { "CONTENT_TYPE" => "application/json" }
      expect(response.status).to be_in([401, 404])
    end
  end
end
