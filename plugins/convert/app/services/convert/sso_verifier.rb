# frozen_string_literal: true

module Convert
  # Verifies an SSO token against the site derived from the request host. The payload's
  # site_id is never trusted to select another tenant: the token must match Current.site.
  class SsoVerifier
    MAX_LIFETIME = 120
    NONCE_PATTERN = /\A[a-zA-Z0-9_-]{16,128}\z/

    Result = Struct.new(:ok, :link, :payload, :error, keyword_init: true) do
      def ok? = ok == true
    end

    def self.verify(token:, site:)
      new(token: token, site: site).verify
    end

    def initialize(token:, site:)
      @token = token
      @site = site
    end

    def verify
      return failure("site_unavailable") unless @site

      link = @site.respond_to?(:convert_site_link) ? @site.convert_site_link : nil
      return failure("site_unavailable") unless link
      return failure("site_unavailable") unless link.active?

      payload = Convert::Token.verify(@token, link.site_secret)
      return failure("invalid_token", link: link) unless payload
      return failure("invalid_version", link: link) unless payload["v"].to_i == 1
      return failure("site_mismatch", link: link) unless payload["site_id"].to_i == @site.id
      return failure("org_mismatch", link: link) unless payload["org"].to_s == link.organisation_id.to_s

      iat = integer(payload["iat"])
      exp = integer(payload["exp"])
      return failure("invalid_time", link: link) unless iat && exp
      return failure("invalid_window", link: link) unless exp > iat && (exp - iat) <= MAX_LIFETIME
      return failure("expired", link: link) if Time.now.to_i >= exp

      nonce = payload["nonce"].to_s
      return failure("invalid_nonce", link: link) unless nonce.match?(NONCE_PATTERN)
      unless Convert::NonceStore.consume!(site_id: @site.id, nonce: nonce, exp: exp)
        return failure("reused_nonce", link: link)
      end

      Result.new(ok: true, link: link, payload: payload)
    end

    private

    def integer(value)
      Integer(value, exception: false)
    end

    def failure(error, link: nil)
      Result.new(ok: false, link: link, error: error)
    end
  end
end
