# frozen_string_literal: true

module Convert
  # POST /convert/events — browser page-event beacon for linked sites. Accepts only the
  # contract's three event names, requires ink_vid=1, attaches the site from Current.site
  # and the visitor token from the cookie, rate limits per visitor, and enqueues delivery.
  class EventsController < ApplicationController
    skip_forgery_protection

    ALLOWED_EVENTS = %w[page_viewed cta_clicked funnel_step_viewed].freeze
    VISITOR_TOKEN_PATTERN = /\A[0-9a-f]{32}\z/i

    def create
      link = Current.site&.convert_site_link
      return render_ignored("not_linked") unless link&.active?
      return render_ignored("not_identified") unless cookies["ink_vid"].to_s == "1"

      event_name = data["event"].to_s
      return render json: { ok: false, error: "invalid event" }, status: :unprocessable_entity unless ALLOWED_EVENTS.include?(event_name)

      visitor_token = cookies["ink_vt"].to_s
      return render_ignored("missing_visitor") unless visitor_token.match?(VISITOR_TOKEN_PATTERN)

      if Convert::RateLimiter.event_limited?(site_id: Current.site.id, visitor_token: visitor_token)
        return render json: { ok: false, error: "rate limited" }, status: :too_many_requests
      end

      page = find_page(data["page_id"])
      utm = normalized_utm(data["utm"])
      event = {
        "event" => event_name,
        "visitor_token" => visitor_token,
        "event_id" => "ink-#{SecureRandom.uuid}",
        "occurred_at" => Time.current.utc.iso8601,
        "properties" => {
          "site_id" => Current.site.id,
          "page_id" => page&.id,
          "page_title" => page&.title.to_s.presence || clean_string(data["page_title"], 200),
          "url" => clean_string(data["url"], 2048),
          "referrer" => clean_string(data["referrer"], 2048),
          "utm_source" => clean_string(utm["source"], 255),
          "utm_medium" => clean_string(utm["medium"], 255),
          "utm_campaign" => clean_string(utm["campaign"], 255),
          "utm_term" => clean_string(utm["term"], 255),
          "utm_content" => clean_string(utm["content"], 255)
        }
      }

      Convert::RelayEventJob.perform_later(Current.site.id, link.id, event)
      render json: { ok: true, accepted: true }, status: :accepted
    end

    private

    def data
      @data ||= begin
        raw = request.raw_post.to_s
        parsed = (JSON.parse(raw) if raw.present? && (request.content_type.to_s.include?("json") || params[:event].blank?))
        parsed.is_a?(Hash) && parsed.key?("event") ? parsed : params.to_unsafe_h
      rescue JSON::ParserError
        params.to_unsafe_h
      end
    end

    def render_ignored(reason)
      render json: { ok: true, ignored: true, reason: reason }, status: :accepted
    end

    def find_page(raw_id)
      id = Integer(raw_id, exception: false)
      return nil unless id && id.positive?

      Current.site.pages.find_by(id: id)
    end

    def normalized_utm(value)
      hash = value.is_a?(ActionController::Parameters) ? value.to_unsafe_h : value
      return {} unless hash.is_a?(Hash)

      hash.deep_stringify_keys
    end

    def clean_string(value, max)
      value.to_s.strip.first(max)
    end
  end
end
