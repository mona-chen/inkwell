# frozen_string_literal: true

module Convert
  # Relays funnel_step_viewed for identified visitors (ink_vid=1) on linked sites.
  module FunnelEvents
    module_function

    def relay(step:, visitor_token:, site:, cookies:)
      link = site.respond_to?(:convert_site_link) ? site.convert_site_link : nil
      return unless link&.active?
      return unless cookies["ink_vid"].to_s == "1"
      return if Convert::RateLimiter.event_limited?(site_id: site.id, visitor_token: visitor_token)

      page = step.page
      event = {
        "event" => "funnel_step_viewed",
        "visitor_token" => visitor_token,
        "event_id" => "ink-funnel-#{step.id}-#{visitor_token}",
        "occurred_at" => Time.current.utc.iso8601,
        "properties" => {
          "site_id" => site.id,
          "funnel_id" => step.funnel_id,
          "funnel_name" => step.funnel.name,
          "step" => step.position,
          "step_name" => step.name,
          "step_kind" => step.kind,
          "page_id" => page.id,
          "page_title" => page.title,
          "url" => page.url
        }
      }
      Convert::RelayEventJob.perform_later(site.id, link.id, event)
    end
  end
end
