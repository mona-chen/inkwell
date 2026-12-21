# frozen_string_literal: true

module Convert
  # Environment-driven configuration. The Convert integration is off when the platform
  # secret is unset (the platform API then answers 404).
  module Config
    module_function

    def platform_secret
      ENV["CONVERT_PLATFORM_SECRET"].to_s.strip.presence
    end

    def platform_enabled?
      platform_secret.present?
    end

    def convert_url
      ENV["CONVERT_URL"].to_s.strip.presence
    end

    def sites_domain
      ENV["CONVERT_SITES_DOMAIN"].to_s.strip.presence || Site.multisite_base_domain
    end
  end
end
