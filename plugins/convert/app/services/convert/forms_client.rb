# frozen_string_literal: true

require "net/http"
require "uri"

module Convert
  # Reads the forms this site may use from Convert (GET /v1/page_forms), with the site's own key.
  # Returns { forms:, new_url: }, or nil when Convert can't be reached or refuses.
  module FormsClient
    TIMEOUT_SECONDS = 5

    module_function

    def list(link)
      base = link.effective_convert_url.to_s.chomp("/")
      uri = URI.parse("#{base}/v1/page_forms")
      return unless uri.is_a?(URI::HTTP) && uri.host.present? && link.convert_api_key.present?

      request = Net::HTTP::Get.new(uri)
      request["Authorization"] = "Bearer #{link.convert_api_key}"
      request["Accept"] = "application/json"
      request["User-Agent"] = "Inkwell-Convert/1.0"
      response = Net::HTTP.start(uri.host, uri.port, use_ssl: uri.scheme == "https",
        open_timeout: TIMEOUT_SECONDS, read_timeout: TIMEOUT_SECONDS) { |http| http.request(request) }
      return unless response.is_a?(Net::HTTPSuccess)

      payload = JSON.parse(response.body)
      {
        new_url: "#{base}#{local_path(payload["new_path"])}",
        forms: Array(payload["forms"]).map { |form| form.merge("edit_url" => "#{base}#{local_path(form["edit_path"])}").except("edit_path") }
      }
    rescue URI::InvalidURIError, JSON::ParserError, SocketError, SystemCallError, IOError, Timeout::Error, OpenSSL::SSL::SSLError => error
      Rails.logger.warn("[Convert] could not list forms: #{error.class}")
      nil
    end

    def local_path(path) = path.to_s.match?(%r{\A/(?!/)}) ? path : "/forms"
  end
end
