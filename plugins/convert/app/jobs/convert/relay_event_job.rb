# frozen_string_literal: true

module Convert
  # Delivers one queued page event to Convert. Retries on 5xx/timeouts with polynomial
  # backoff; 4xx responses and invalid/stale links are discarded.
  class RelayEventJob < ApplicationJob
    queue_as :low

    class RetryableError < StandardError; end
    class DiscardableError < StandardError; end

    retry_on RetryableError, wait: :polynomially_longer, attempts: 6
    discard_on DiscardableError

    def perform(site_id, link_id, payload)
      link = Convert::SiteLink.find_by(id: link_id)
      raise DiscardableError, "Convert site link not found" unless link
      raise DiscardableError, "Convert site link does not belong to this site" unless link.site_id == site_id
      raise DiscardableError, "Convert site link is not active" unless link.active?
      raise DiscardableError, "Convert API key is missing" if link.convert_api_key.blank?

      convert_url = link.effective_convert_url
      raise DiscardableError, "Convert URL is missing" if convert_url.blank?

      result = Convert::EventRelay.deliver(convert_url: convert_url, api_key: link.convert_api_key, payload: payload)
      case result[:status]
      when :retry
        raise RetryableError, result[:error].presence || "Convert responded with HTTP #{result[:code]}"
      when :discard
        raise DiscardableError, result[:error].presence || "Convert rejected the event with HTTP #{result[:code]}"
      end
    end
  end
end
