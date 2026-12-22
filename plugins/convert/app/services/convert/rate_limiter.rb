# frozen_string_literal: true

module Convert
  # Fixed-window counter in Rails.cache (Solid Cache in production). Fails open when the
  # cache backend cannot count (e.g. the test null_store) and closed on unexpected errors.
  module RateLimiter
    EVENT_LIMIT = 60
    EVENT_PERIOD = 60

    module_function

    def event_limited?(site_id:, visitor_token:)
      limited?(key: "convert:events:#{site_id}:#{visitor_token}", limit: EVENT_LIMIT, period: EVENT_PERIOD)
    end

    def limited?(key:, limit:, period:)
      window = Time.current.to_i / period.to_i
      count = Convert::Cache.store.increment("#{key}:#{window}", 1, expires_in: period.to_i * 2)
      return false if count.nil?

      count > limit
    rescue StandardError => error
      Rails.logger.warn("[Convert] rate limiter failed: #{error.class}: #{error.message}")
      true
    end
  end
end
