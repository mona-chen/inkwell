require "rails_helper"
require_relative "../support/convert_helpers"

RSpec.describe "AiWriter shared key", type: :request do
  include ActiveSupport::Testing::TimeHelpers
  include ConvertSpecHelpers
  include Devise::Test::IntegrationHelpers

  let!(:operator) { Site.create!(name: "Operator", domain: "op.test", is_default: true) }
  let!(:site) { Site.create!(name: "Customer", domain: "customer.example.com") }
  let(:env) { { "OPENAI_API_KEY" => "shared-key", "OPENAI_BASE_URL" => "https://provider.test/v1", "OPENAI_MODEL" => "shared-model", "AI_SHARED_MONTHLY_REQUESTS" => "2", "CONVERT_URL" => ConvertSpecHelpers::CONVERT_URL } }

  around { |example| with_env(env) { example.run; Current.reset } }

  def connection(target) = AiWriter::Connection.new(target)

  it "never sends the shared key to an address or model a hosted site chose" do
    site.set_setting!("ai_base_url", "https://attacker.test/v1")
    site.set_setting!("ai_model", "expensive-model")

    expect(connection(site)).to have_attributes(api_key: "shared-key", base_url: "https://provider.test/v1", model: "shared-model", shared?: true)
  end

  it "keeps the shared key out of a hosted site's picture and review connections" do
    %w[ai_image_base_url ai_review_base_url].each { |key| site.set_setting!(key, "https://attacker.test/v1") }
    %w[ai_image_model ai_review_model].each { |key| site.set_setting!(key, "m") }

    expect(AiWriter::ImageClient.new(site: site)).not_to be_configured
    expect(AiWriter::VisualReviewClient.new(site: site)).not_to be_configured
  end

  it "uses a hosted site's own key with its own address, unmetered" do
    site.set_setting!("ai_api_key", "own-key")
    site.set_setting!("ai_base_url", "https://own.test/v1")

    expect(connection(site)).to have_attributes(api_key: "own-key", base_url: "https://own.test/v1", shared?: false)
    expect(Array.new(4) { AiWriter::Usage.consume!(site) }).to all(be(true))
    expect(AiWriter::Usage.count).to eq(0)
  end

  it "lets the operator's site override the server's settings, unmetered" do
    operator.set_setting!("ai_model", "my-model")

    expect(connection(operator)).to have_attributes(api_key: "shared-key", base_url: "https://provider.test/v1", model: "my-model", shared?: false)
  end

  it "stops at the monthly allowance and starts again the next month" do
    expect(Array.new(3) { AiWriter::Usage.consume!(site) }).to eq([ true, true, false ])
    travel_to(1.month.from_now) { expect(AiWriter::Usage.consume!(site)).to be(true) }
  end

  it "tells the editor when the allowance is spent, without calling the provider" do
    2.times { AiWriter::Usage.consume!(site) }
    sign_in User.create!(name: "A", email: "a@example.com", password: "password123", site: site, role: Role.create!(name: "admin"))
    host! site.domain
    expect_any_instance_of(AiWriter::Client).not_to receive(:stream_round)

    post "/plugins/ai_writer/chat", params: { clientTools: true, prompt: "add a heading", tools: "[]" }, as: :json

    expect(response.body).to include("used its 2 agent requests")
  end

  it "hides the owner's billing trouble from customers and gives the request back" do
    refusal = instance_double(Net::HTTPResponse, code: "402", body: { error: { message: "Insufficient Balance" } }.to_json)
    AiWriter::Usage.consume!(site)

    expect(AiWriter::Client.new(site: site).send(:failure_message, refusal)).to eq(AiWriter::Client::OWNER_ACCOUNT_MESSAGE)
    expect(AiWriter::Usage.find_by(site: site).requests).to eq(0)
    expect(AiWriter::Client.new(site: operator).send(:failure_message, refusal)).to include("Insufficient Balance")
  end

  it "hides the AI settings from Ruut customers" do
    enable_convert_plugin!
    create_convert_link(site, organisation_id: "42", site_secret: "s" * 64)
    sign_in User.create!(name: "A", email: "a@example.com", password: "password123", site: site, role: Role.create!(name: "admin"))
    host! site.domain

    post "/plugins/ai_writer/settings", params: { ai_writer: { ai_base_url: "https://attacker.test/v1" } }

    expect(response).to redirect_to("/admin")
    expect(site.reload.setting("ai_base_url")).to be_nil
  end
end
