# frozen_string_literal: true

require "rails_helper"
require_relative "../support/convert_helpers"

RSpec.describe "Convert events endpoint", type: :request do
  include ConvertSpecHelpers

  let!(:site) { Site.create!(name: "Acme", domain: "events.example.com", subdomain: "events", active_theme: "default") }
  let!(:link) { create_convert_link(site, organisation_id: "42") }
  let(:role) { Role.find_or_create_by!(name: "site_owner") }
  let!(:author) { User.create!(name: "Owner", email: "events-owner@acme.test", password: "password123", site: site, role: role) }
  let!(:page) { site.pages.create!(title: "Landing Page", slug: "landing-page", status: "published", template: "default", author: author) }
  let(:visitor_token) { "a" * 32 }

  before do
    host! site.domain
    allow(Rails).to receive(:cache).and_return(ActiveSupport::Cache::MemoryStore.new)
  end

  def post_event(payload, cookies: { "ink_vid" => "1", "ink_vt" => "a" * 32 })
    cookie_header = cookies.map { |key, value| "#{key}=#{value}" }.join("; ")
    post "/convert/events",
      params: payload.to_json,
      headers: { "CONTENT_TYPE" => "application/json", "ACCEPT" => "application/json", "Cookie" => cookie_header }
  end

  it "ignores beacons without ink_vid=1" do
    expect(Convert::RelayEventJob).not_to receive(:perform_later)

    post_event({ "event" => "page_viewed", "page_id" => page.id }, cookies: { "ink_vt" => visitor_token })

    expect(response).to have_http_status(:accepted)
    expect(JSON.parse(response.body)).to include("ignored" => true, "reason" => "not_identified")
  end

  it "ignores beacons without a visitor token" do
    expect(Convert::RelayEventJob).not_to receive(:perform_later)

    post_event({ "event" => "page_viewed", "page_id" => page.id }, cookies: { "ink_vid" => "1" })

    expect(response).to have_http_status(:accepted)
    expect(JSON.parse(response.body)).to include("ignored" => true, "reason" => "missing_visitor")
  end

  it "rejects unknown event names" do
    expect(Convert::RelayEventJob).not_to receive(:perform_later)

    post_event({ "event" => "page_hacked", "page_id" => page.id })

    expect(response).to have_http_status(:unprocessable_entity)
    expect(JSON.parse(response.body)).to include("ok" => false)
  end

  it "accepts the three contract event names" do
    allow(Convert::RelayEventJob).to receive(:perform_later)

    %w[page_viewed cta_clicked funnel_step_viewed].each do |event_name|
      post_event({ "event" => event_name, "page_id" => page.id })
      expect(response).to have_http_status(:accepted)
    end
  end

  it "enqueues a normalised event scoped to the current site" do
    other_site = Site.create!(name: "Other", domain: "other-events.example.com", subdomain: "other-events")
    expect(Convert::RelayEventJob).to receive(:perform_later) do |site_id, link_id, event|
      expect(site_id).to eq(site.id)
      expect(link_id).to eq(link.id)
      expect(event["event"]).to eq("page_viewed")
      expect(event["visitor_token"]).to eq(visitor_token)
      expect(event["event_id"]).to match(/\Aink-[0-9a-f-]{36}\z/)
      expect(event["occurred_at"]).to match(/\A\d{4}-\d{2}-\d{2}T/)

      properties = event["properties"]
      expect(properties).to include(
        "site_id" => site.id,
        "page_id" => page.id,
        "page_title" => "Landing Page",
        "url" => "https://events.example.com/landing-page?utm_source=newsletter",
        "referrer" => "https://search.example.com/",
        "utm_source" => "newsletter",
        "utm_medium" => "email",
        "utm_campaign" => "launch",
        "utm_term" => "pages",
        "utm_content" => "hero"
      )
    end

    post_event(
      {
        "event" => "page_viewed",
        "site_id" => other_site.id,
        "page_id" => page.id,
        "url" => "https://events.example.com/landing-page?utm_source=newsletter",
        "referrer" => "https://search.example.com/",
        "utm" => {
          "source" => "newsletter", "medium" => "email", "campaign" => "launch",
          "term" => "pages", "content" => "hero"
        }
      }
    )

    expect(response).to have_http_status(:accepted)
  end

  it "does not resolve a page from another site" do
    other_site = Site.create!(name: "Other", domain: "other-events.example.com", subdomain: "other-events")
    other_author = User.create!(name: "Other Owner", email: "other-events-owner@acme.test", password: "password123", site: other_site, role: role)
    foreign_page = other_site.pages.create!(title: "Secret", slug: "secret", status: "published", template: "default", author: other_author)

    expect(Convert::RelayEventJob).to receive(:perform_later) do |_site_id, _link_id, event|
      expect(event["properties"]["page_id"]).to be_nil
      expect(event["properties"]["page_title"]).not_to eq("Secret")
    end

    post_event({ "event" => "page_viewed", "page_id" => foreign_page.id, "page_title" => "" })
    expect(response).to have_http_status(:accepted)
  end

  it "rate limits per visitor" do
    stub_const("Convert::RateLimiter::EVENT_LIMIT", 2)
    allow(Convert::RelayEventJob).to receive(:perform_later)

    post_event({ "event" => "page_viewed", "page_id" => page.id }, cookies: { "ink_vid" => "1", "ink_vt" => visitor_token })
    expect(response).to have_http_status(:accepted)
    post_event({ "event" => "page_viewed", "page_id" => page.id }, cookies: { "ink_vid" => "1", "ink_vt" => visitor_token })
    expect(response).to have_http_status(:accepted)
    post_event({ "event" => "page_viewed", "page_id" => page.id }, cookies: { "ink_vid" => "1", "ink_vt" => visitor_token })
    expect(response).to have_http_status(:too_many_requests)

    post_event({ "event" => "page_viewed", "page_id" => page.id }, cookies: { "ink_vid" => "1", "ink_vt" => "b" * 32 })
    expect(response).to have_http_status(:accepted)
  end

  it "ignores beacons for unlinked sites" do
    unlinked = Site.create!(name: "Unlinked", domain: "unlinked.example.com", subdomain: "unlinked")
    host! unlinked.domain
    expect(Convert::RelayEventJob).not_to receive(:perform_later)

    post_event({ "event" => "page_viewed", "page_id" => 1 })

    expect(response).to have_http_status(:accepted)
    expect(JSON.parse(response.body)).to include("ignored" => true)
  end
end
