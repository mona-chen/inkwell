# frozen_string_literal: true

module Convert
  module Api
    # Platform API base for Convert → Inkwell calls. Verifies the shared platform secret,
    # timestamp window (300s), and HMAC-SHA256 over "#{timestamp}.#{raw_body}" in constant
    # time. The whole platform surface returns 404 when CONVERT_PLATFORM_SECRET is unset.
    class BaseController < ActionController::API
      MAX_CLOCK_SKEW = 300

      before_action :require_platform_secret!
      before_action :verify_platform_signature!

      rescue_from ActiveRecord::RecordNotFound, with: :render_not_found
      rescue_from JSON::ParserError, with: :render_invalid_json

      private

      def require_platform_secret!
        render_error("not_found", status: :not_found) if Convert::Config.platform_secret.blank?
      end

      def verify_platform_signature!
        secret = Convert::Config.platform_secret
        timestamp = request.headers["X-Ruut-Timestamp"].to_s
        signature = request.headers["X-Ruut-Signature"].to_s

        valid = timestamp.match?(/\A\d+\z/) &&
          signature.start_with?("v1=") &&
          (Time.now.to_i - timestamp.to_i).abs <= MAX_CLOCK_SKEW
        return render_error("invalid signature", status: :unauthorized) unless valid

        expected = "v1=#{OpenSSL::HMAC.hexdigest('SHA256', secret, "#{timestamp}.#{raw_body}")}"
        return render_error("invalid signature", status: :unauthorized) unless secure_equal?(expected, signature.downcase)
      end

      def secure_equal?(left, right)
        return false unless left.is_a?(String) && right.is_a?(String)
        return false unless left.bytesize == right.bytesize

        ActiveSupport::SecurityUtils.secure_compare(left, right)
      end

      def raw_body
        @raw_body ||= request.raw_post.to_s
      end

      def json_body!
        @json_body ||= begin
          parsed = JSON.parse(raw_body)
          raise JSON::ParserError, "JSON object expected" unless parsed.is_a?(Hash)

          parsed
        end
      end

      def render_ok(payload = {}, status: :ok)
        render json: { ok: true }.merge(payload), status: status
      end

      def render_error(message, status:)
        render json: { ok: false, error: message.to_s }, status: status
      end

      def render_not_found(_error = nil)
        render_error("not found", status: :not_found)
      end

      def render_invalid_json(_error = nil)
        render_error("invalid json", status: :bad_request)
      end
    end
  end
end
