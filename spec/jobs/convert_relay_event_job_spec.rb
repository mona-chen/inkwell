# frozen_string_literal: true

require "rails_helper"
require "webmock/rspec"
require_relative "../support/convert_helpers"

RSpec.describe Convert::RelayEventJob do
  include ConvertSpecHelpers

  let!(:site) { Site.create!(name: "Acme", domain: "job.example.com", subdomain: "job") }
  let!(:link) { create_convert_link(site, organisation_id: "42", convert_url: "https://convert.test", convert_api_key: "rk_live_job") }
  let(:event) do
    {
      "event" => "page_viewed",
      "visitor_token" => "a" * 32,
      "event_id" => "ink-1234",
      "occurred_at" => "2026-12-21T10:00:00Z",
      "properties" => { "site_id" => site.id, "page_id" => 7, "page_title" => "Landing", "url" => "https://job.example.com/" }
    }
  end

  around do |example|
    previous_adapter = ActiveJob::Base.queue_adapter
    ActiveJob::Base.queue_adapter = :test
    ActiveJob::Base.queue_adapter.enqueued_jobs.clear
    example.run
  ensure
    ActiveJob::Base.queue_adapter = previous_adapter
  end

  it "POSTs the payload with the bearer key and JSON headers" do
    captured = nil
    stub_request(:post, "https://convert.test/v1/page_events").with do |request|
      expect(request.headers["Authorization"]).to eq("Bearer rk_live_job")
      expect(request.headers["Content-Type"]).to eq("application/json")
      captured = JSON.parse(request.body)
      true
    end.to_return(status: 202, body: '{"success":true}', headers: { "Content-Type" => "application/json" })

    described_class.perform_now(site.id, link.id, event)

    expect(captured).to eq(event)
    expect(ActiveJob::Base.queue_adapter.enqueued_jobs).to be_empty
  end

  it "appends /v1/page_events to a convert_url that carries a path prefix" do
    link.update!(convert_url: "https://convert.test/base")
    stub_request(:post, "https://convert.test/base/v1/page_events").to_return(status: 202)

    described_class.perform_now(site.id, link.id, event)

    expect(WebMock).to have_requested(:post, "https://convert.test/base/v1/page_events")
  end

  it "retries on 5xx responses" do
    stub_request(:post, "https://convert.test/v1/page_events").to_return(status: 503)

    expect { described_class.perform_now(site.id, link.id, event) }.not_to raise_error

    expect(ActiveJob::Base.queue_adapter.enqueued_jobs.size).to eq(1)
    expect(ActiveJob::Base.queue_adapter.enqueued_jobs.first[:job]).to eq(described_class)
  end

  it "retries on timeouts" do
    stub_request(:post, "https://convert.test/v1/page_events").to_timeout

    expect { described_class.perform_now(site.id, link.id, event) }.not_to raise_error

    expect(ActiveJob::Base.queue_adapter.enqueued_jobs.size).to eq(1)
  end

  it "discards on 4xx responses without retrying" do
    stub_request(:post, "https://convert.test/v1/page_events").to_return(status: 422, body: '{"error":"bad"}')

    expect { described_class.perform_now(site.id, link.id, event) }.not_to raise_error

    expect(ActiveJob::Base.queue_adapter.enqueued_jobs).to be_empty
  end

  it "discards when the link does not belong to the site" do
    other_site = Site.create!(name: "Other", domain: "other-job.example.com", subdomain: "other-job")
    described_class.perform_now(other_site.id, link.id, event)
    expect(WebMock).not_to have_requested(:post, "https://convert.test/v1/page_events")
  end

  it "discards when the link is suspended or missing an API key" do
    link.update!(status: "suspended")
    described_class.perform_now(site.id, link.id, event)

    link.update!(status: "active", convert_api_key: nil)
    described_class.perform_now(site.id, link.id, event)

    expect(WebMock).not_to have_requested(:post, "https://convert.test/v1/page_events")
  end
end
