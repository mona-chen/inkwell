module Funnels
  # POST /plugins/funnels/track — the funnel page beacon. Records one visit per visitor per
  # step, marks it converted when asked, and announces the step so other plugins (Convert)
  # can react. The visitor is the first-party ink_vt cookie; nothing else is trusted.
  class TrackController < ActionController::Base
    skip_forgery_protection

    PER_MINUTE = 120

    def create
      token = cookies["ink_vt"].to_s
      return head(:accepted) unless token.match?(Funnels::Visit::TOKEN_FORMAT)
      return head(:too_many_requests) if limited?

      step = Funnels::Step.joins(:funnel).where(funnels_funnels: { site_id: Current.site&.id, status: "live" }).find_by(id: payload["step_id"])
      return head(:accepted) unless step

      converted = ActiveModel::Type::Boolean.new.cast(payload["converted"]) == true
      visit = Funnels::Visit.record!(step: step, visitor_token: token, converted: converted)
      if !converted && visit.previously_new_record?
        Inkwell::Hooks.fire(:funnel_step_viewed, step: step, visitor_token: token, site: Current.site, cookies: cookies)
      end
      head :accepted
    end

    private

    def payload
      @payload ||= begin
        parsed = JSON.parse(request.raw_post.presence || "{}")
        parsed.is_a?(Hash) ? parsed : {}
      rescue JSON::ParserError
        params.to_unsafe_h
      end
    end

    def limited?
      key = "funnels:track:#{request.remote_ip}:#{Time.current.to_i / 60}"
      count = Rails.cache.increment(key, 1, expires_in: 2.minutes)
      count = Rails.cache.write(key, 1, expires_in: 2.minutes) && 1 if count.nil?
      count.to_i > PER_MINUTE
    end
  end
end
