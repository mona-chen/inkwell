# frozen_string_literal: true

module ConvertSpecHelpers
  PLATFORM_SECRET = "test-platform-secret-32-bytes-long!!"
  CONVERT_URL = "https://convert.test"

  def platform_secret = ConvertSpecHelpers::PLATFORM_SECRET
  def convert_url = ConvertSpecHelpers::CONVERT_URL

  def enable_convert_plugin!
    InstalledPlugin.find_or_create_by!(slug: "convert") do |plugin|
      plugin.name = "Convert"
      plugin.version = "1.0.0"
    end.update!(active: true)
    Inkwell::Hooks.remove_source!("convert")
    Convert::Engine.instance.on_activate
  end

  def with_env(values)
    previous = values.keys.index_with { |key| ENV[key] }
    values.each { |key, value| value.nil? ? ENV.delete(key) : ENV[key] = value.to_s }
    yield
  ensure
    previous.each { |key, value| value.nil? ? ENV.delete(key) : ENV[key] = value }
  end

  def signed_platform_headers(body, secret: ConvertSpecHelpers::PLATFORM_SECRET, timestamp: Time.now.to_i)
    signature = OpenSSL::HMAC.hexdigest("SHA256", secret, "#{timestamp}.#{body}")
    {
      "CONTENT_TYPE" => "application/json",
      "ACCEPT" => "application/json",
      "X-Ruut-Timestamp" => timestamp.to_s,
      "X-Ruut-Signature" => "v1=#{signature}"
    }
  end

  def platform_post(path, body, secret: ConvertSpecHelpers::PLATFORM_SECRET, timestamp: Time.now.to_i, headers: {})
    json = body.is_a?(String) ? body : body.to_json
    post path, params: json, headers: signed_platform_headers(json, secret: secret, timestamp: timestamp).merge(headers)
  end

  def platform_put(path, body, secret: ConvertSpecHelpers::PLATFORM_SECRET, timestamp: Time.now.to_i)
    json = body.is_a?(String) ? body : body.to_json
    put path, params: json, headers: signed_platform_headers(json, secret: secret, timestamp: timestamp)
  end

  def provision_payload(overrides = {})
    {
      "organisation_id" => "42",
      "organisation_name" => "Acme",
      "subdomain" => "acme",
      "owner" => { "email" => "owner@acme.test", "name" => "Ada Owner" },
      "convert_url" => ConvertSpecHelpers::CONVERT_URL,
      "convert_api_key" => "rk_live_secret",
      "site_secret" => "a" * 64,
      "entitlements" => {
        "plan" => "growth", "max_pages" => 50, "max_funnels" => 10, "custom_domains" => 1,
        "custom_code" => true, "remove_branding" => false, "monthly_visitors" => 10_000
      }
    }.deep_merge(overrides)
  end

  def create_convert_link(site, overrides = {})
    Convert::SiteLink.create!({
      site: site,
      organisation_id: "org-#{site.id}",
      convert_url: ConvertSpecHelpers::CONVERT_URL,
      convert_api_key: "rk_live_site",
      site_secret: "b" * 64,
      entitlements: {
        "plan" => "growth", "max_pages" => 50, "custom_domains" => 1,
        "custom_code" => true, "remove_branding" => false
      },
      status: "active"
    }.merge(overrides))
  end

  def sso_token(link, site:, overrides: {}, secret: nil, now: Time.now.to_i)
    payload = {
      "v" => 1,
      "site_id" => site.id,
      "org" => link.organisation_id,
      "email" => "user@acme.test",
      "name" => "User Name",
      "role" => "admin",
      "iat" => now,
      "exp" => now + 60,
      "nonce" => SecureRandom.hex(16),
      "return_to" => "/admin"
    }.merge(overrides)
    Convert::Token.sign(secret || link.site_secret, payload.to_json)
  end
end
