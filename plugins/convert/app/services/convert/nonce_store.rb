# frozen_string_literal: true

module Convert
  # Single-use SSO nonce store backed by Rails.cache until the token's expiry.
  module NonceStore
    module_function

    def consume!(site_id:, nonce:, exp:)
      key = "convert:sso:nonce:#{site_id}:#{nonce}"
      expires_at = Time.at([ exp.to_i, Time.now.to_i ].max + 1)
      Convert::Cache.store.write(key, true, expires_at: expires_at, unless_exist: true) == true
    rescue StandardError => error
      Rails.logger.warn("[Convert] SSO nonce store failed: #{error.class}: #{error.message}")
      false
    end
  end
end
