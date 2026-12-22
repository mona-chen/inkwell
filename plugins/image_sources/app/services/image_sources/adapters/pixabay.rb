require "uri"

module ImageSources
  module Adapters
    # Pixabay: stock photos and illustrations under the Pixabay Content License (free for
    # commercial use, no attribution required). Pixabay asks API users to download images to
    # their own server rather than hotlink them, which is exactly what sideloading does.
    # Needs a free API key.
    class Pixabay < Adapter
      provider "pixabay"
      kind "photo"
      label "Pixabay"
      homepage "https://pixabay.com"
      default_license "Pixabay Content License"
      attribution_required false
      may_hotlink false

      ENDPOINT = "https://pixabay.com/api/".freeze
      LICENSE_URL = "https://pixabay.com/service/license-summary/".freeze
      MAX_RESULTS = 20

      def api_key = Settings.pixabay_api_key(site)
      def available? = api_key.present?

      def search(query:, limit:)
        uri = URI.parse(ENDPOINT)
        # Pixabay's minimum page size is 3.
        uri.query = URI.encode_www_form(key: api_key, q: query.to_s.first(100), image_type: "photo", safesearch: "true", per_page: limit.to_i.clamp(3, MAX_RESULTS))
        payload = Http.get_json(uri.to_s)
        Array(payload["hits"]).filter_map { |row| build_result(row) }
      end

      private

      def build_result(row)
        download = row["largeImageURL"].presence || row["webformatURL"].presence
        return unless download

        Result.new(
          title: row["tags"].presence,
          download_url: download,
          fallback_url: row["webformatURL"].presence,
          page_url: row["pageURL"].presence,
          creator: row["user"].presence,
          creator_url: (row["user"].present? && row["user_id"].present?) ? "https://pixabay.com/users/#{row['user']}-#{row['user_id']}/" : nil,
          license: default_license,
          license_url: LICENSE_URL
        )
      end
    end
  end
end
