# frozen_string_literal: true

module Convert
  # Converts Convert's entitlements payload into the checks Inkwell enforces locally.
  module Entitlements
    BOOLEAN_KEYS = %w[custom_code remove_branding].freeze

    module_function

    def normalize(value)
      return {} unless value.is_a?(Hash)

      normalized = value.deep_stringify_keys
      BOOLEAN_KEYS.each do |key|
        normalized[key] = truthy?(normalized[key]) if normalized.key?(key)
      end
      normalized
    end

    def update!(link, entitlements)
      normalized = normalize(entitlements)
      link.update!(entitlements: normalized)
      apply_to_site!(link.site, normalized)
      link
    end

    # Maps `custom_code` onto the site's capability override (the entitlement-driven
    # capability) and keeps the site's human-facing plan in step.
    def apply_to_site!(site, entitlements)
      normalized = normalize(entitlements)
      settings = (site.settings.is_a?(Hash) ? site.settings.deep_dup : {})
      capabilities = settings["capabilities"].is_a?(Hash) ? settings["capabilities"].deep_dup : {}
      capabilities["custom_code"] = truthy?(normalized["custom_code"])
      settings["capabilities"] = capabilities

      attributes = { settings: settings }
      attributes[:plan] = normalized["plan"].to_s if normalized["plan"].present? && site.respond_to?(:plan=)
      # update_columns avoids re-validating unrelated autosaved associations (e.g. an invalid
      # custom domain that was just rejected) while still keeping the site record in sync.
      site.update_columns(attributes)
      site
    end

    def max_pages(link)
      integer_or_nil(link&.entitlements&.dig("max_pages"))
    end

    def custom_domains(link)
      integer_or_nil(link&.entitlements&.dig("custom_domains"))
    end

    def custom_code?(link)
      truthy?(link&.entitlements&.dig("custom_code"))
    end

    def remove_branding?(link)
      truthy?(link&.entitlements&.dig("remove_branding"))
    end

    def integer_or_nil(value)
      return nil if value.nil?

      Integer(value, exception: false)
    end

    def truthy?(value)
      ActiveModel::Type::Boolean.new.cast(value) == true
    end
  end
end
