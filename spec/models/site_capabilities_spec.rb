require "rails_helper"

RSpec.describe SiteCapabilities do
  def site(tier: "trusted", settings: {})
    Site.create!(name: "Site #{SecureRandom.hex(3)}", domain: "#{SecureRandom.hex(5)}.example.com", capability_tier: tier, settings: settings)
  end

  it "defaults sites to the trusted tier with every capability enabled" do
    record = site
    expect(record.capability_tier).to eq("trusted")
    expect(SiteCapabilities::CAPABILITIES.keys).to match_array(%i[theme_install theme_delete theme_code_edit live_plugins plugin_management mcp_write raw_html_server custom_code])
    expect(record.capabilities.values).to all(be(true))
  end

  it "keeps the safe customer subset, with custom code on by default" do
    record = site(tier: "customer")
    expect(record.capabilities).to eq(
      theme_install: false, theme_delete: false, theme_code_edit: false,
      live_plugins: false, plugin_management: false, mcp_write: false,
      raw_html_server: false, custom_code: true
    )
  end

  it "rejects unknown tiers and unknown capabilities" do
    record = site
    record.capability_tier = "root"
    expect(record).not_to be_valid
    expect { record.capability?(:launch_rockets) }.to raise_error(ArgumentError)
  end

  it "allows settings overrides only to restrict a capability, except custom_code which may be granted" do
    customer = site(tier: "customer", settings: { "capabilities" => { "theme_install" => true, "custom_code" => false } })
    expect(customer.capability?(:theme_install)).to be(false)
    expect(customer.capability?(:custom_code)).to be(false)
    expect(customer.capability?(:theme_delete)).to be(false)

    granted = site(tier: "customer", settings: { "capabilities" => { "custom_code" => true } })
    expect(granted.capability?(:custom_code)).to be(true)

    restricted = site(tier: "trusted", settings: { "capabilities" => { "theme_install" => false, "custom_code" => false } })
    expect(restricted.capability?(:theme_install)).to be(false)
    expect(restricted.capability?(:custom_code)).to be(false)
    expect(restricted.capability?(:raw_html_server)).to be(true)
  end

  it "limits customer theme activation to the allow-list, with default and mono by default" do
    customer = site(tier: "customer")
    expect(customer.allowed_theme_releases).to eq(%w[default mono])
    expect(customer.theme_activation_allowed?("default")).to be(true)
    expect(customer.theme_activation_allowed?("mono")).to be(true)
    expect(customer.theme_activation_allowed?("custom-theme")).to be(false)

    customer.set_setting!("customer_theme_allowlist", %w[default custom-theme])
    expect(customer.reload.allowed_theme_releases).to eq(%w[default custom-theme])
    expect(customer.theme_activation_allowed?("custom-theme")).to be(true)
    expect(customer.theme_activation_allowed?("mono")).to be(false)

    customer.set_setting!("customer_theme_allowlist", "default, mono")
    expect(customer.reload.allowed_theme_releases).to eq(%w[default mono])

    trusted = site(tier: "trusted")
    expect(trusted.allowed_theme_releases).to be_nil
    expect(trusted.theme_activation_allowed?("anything")).to be(true)
  end
end
