# frozen_string_literal: true

require "net/http"
require "uri"

module Convert
  # Delivers one event to Convert's POST /v1/page_events endpoint with Net::HTTP and 5s
  # timeouts. Returns :success (2xx), :retry (5xx/network/timeout), or :discard (4xx/other).
  module EventRelay
    TIMEOUT_SECONDS = 5
    RETRYABLE_ERRORS = [
      Net::OpenTimeout, Net::ReadTimeout, Timeout::Error,
      Errno::ECONNREFUSED, Errno::ECONNRESET, Errno::EHOSTUNREACH,
      SocketError, EOFError, IOError, OpenSSL::SSL::SSLError
    ].freeze

    module_function

    def deliver(convert_url:, api_key:, payload:)
      uri = URI.parse(convert_url.to_s)
      raise ArgumentError, "invalid convert url" unless uri.is_a?(URI::HTTP) && uri.host.present?

      base_path = uri.path.to_s.sub(%r{/+\z}, "")
      http = Net::HTTP.new(uri.host, uri.port)
      http.use_ssl = uri.scheme == "https"
      http.open_timeout = TIMEOUT_SECONDS
      http.read_timeout = TIMEOUT_SECONDS
      http.write_timeout = TIMEOUT_SECONDS if http.respond_to?(:write_timeout=)

      request = Net::HTTP::Post.new("#{base_path}/v1/page_events")
      request["Authorization"] = "Bearer #{api_key}"
      request["Content-Type"] = "application/json"
      request["Accept"] = "application/json"
      request["User-Agent"] = "Inkwell-Convert/1.0"
      request.body = JSON.generate(payload)

      response = http.request(request)
      code = response.code.to_i
      case code
      when 200..299 then { status: :success, code: code }
      when 500..599 then { status: :retry, code: code }
      else { status: :discard, code: code }
      end
    rescue *RETRYABLE_ERRORS => error
      { status: :retry, error: "#{error.class}: #{error.message}" }
    rescue URI::InvalidURIError, ArgumentError => error
      { status: :discard, error: "#{error.class}: #{error.message}" }
    end
  end
end
