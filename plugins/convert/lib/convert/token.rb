# frozen_string_literal: true

module Convert
  # Verifies Convert SSO tokens: base64url(payload).base64url(HMAC-SHA256(secret, payload)).
  # Signatures are compared in constant time and both padded and unpadded base64url are read.
  module Token
    module_function

    def encode_base64url(bytes)
      Base64.urlsafe_encode64(bytes, padding: false)
    end

    def sign(secret, payload_json)
      encoded = encode_base64url(payload_json)
      digest = OpenSSL::HMAC.digest("SHA256", secret.to_s, encoded)
      "#{encoded}.#{encode_base64url(digest)}"
    end

    def decode_base64url(segment)
      return nil unless segment.is_a?(String) && segment.present?
      return nil unless segment.match?(/\A[A-Za-z0-9_\-]+={0,2}\z/)

      stripped = segment.delete("=")
      padded = stripped + ("=" * ((4 - stripped.length % 4) % 4))
      Base64.urlsafe_decode64(padded)
    rescue ArgumentError
      nil
    end

    def verify(token, secret)
      parts = token.to_s.split(".", -1)
      return nil unless parts.length == 2

      encoded, signature_segment = parts
      return nil if encoded.blank? || signature_segment.blank? || secret.to_s.empty?

      signature = decode_base64url(signature_segment)
      return nil if signature.nil?

      expected = OpenSSL::HMAC.digest("SHA256", secret.to_s, encoded)
      return nil unless signature.bytesize == expected.bytesize
      return nil unless ActiveSupport::SecurityUtils.secure_compare(signature, expected)

      payload_json = decode_base64url(encoded)
      return nil if payload_json.nil?

      parsed = JSON.parse(payload_json)
      parsed.is_a?(Hash) ? parsed : nil
    rescue JSON::ParserError
      nil
    end
  end
end
