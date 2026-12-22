# frozen_string_literal: true

module PageBuilder
  class ContentRenderer
    # The `site` source. Only these four readers are exposed to Liquid — associations and
    # arbitrary model methods are never reachable from author content.
    class SiteDrop < Liquid::Drop
      def initialize(site)
        super()
        @site = site
      end

      def name
        @site.name
      end

      def tagline
        @site.setting("tagline").to_s
      end

      def domain
        @site.domain
      end

      def url
        @site.url
      end
    end
  end
end
