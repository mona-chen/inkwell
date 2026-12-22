require "uri"

module ImageSources
  module Adapters
    # Pexels: professional stock photography under the Pexels licence (free for commercial use,
    # no attribution required, though the API asks that the photographer and Pexels be
    # credited where practical, which the media item records). Photos may be downloaded and
    # re-hosted, which is what the sideload pipeline does. Needs a free API key.
    class Pexels < Adapter
      provider "pexels"
      kind "photo"
      label "Pexels"
      homepage "https://www.pexels.com"
      default_license "Pexels License"
      attribution_required false
      may_hotlink false

      ENDPOINT = "https://api.pexels.com/v1/search".freeze
      LICENSE_URL = "https://www.pexels.com/license/".freeze
      MAX_RESULTS = 20

      def api_key = Settings.pexels_api_key(site)
      def available? = api_key.present?

      def search(query:, limit:)
        uri = URI.parse(ENDPOINT)
        uri.query = URI.encode_www_form(query: query, per_page: limit.to_i.clamp(1, MAX_RESULTS))
        payload = Http.get_json(uri.to_s, headers: { "Authorization" => api_key })
        Array(payload["photos"]).filter_map { |row| build_result(row) }
      end

      private

      def build_result(row)
        src = row["src"].is_a?(Hash) ? row["src"] : {}
        # "large2x" is about 1880px wide: sharp on a hero without filing a 6000px original.
        download = src["large2x"].presence || src["large"].presence || src["original"].presence
        return unless download

        Result.new(
          title: row["alt"].presence,
          download_url: download,
          fallback_url: src["large"].presence,
          page_url: row["url"].presence,
          creator: row["photographer"].presence,
          creator_url: row["photographer_url"].presence,
          license: default_license,
          license_url: LICENSE_URL
        )
      end
    end
  end
end
