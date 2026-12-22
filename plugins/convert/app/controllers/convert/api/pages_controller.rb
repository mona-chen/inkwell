# frozen_string_literal: true

module Convert
  module Api
    # POST /convert/api/sites/:site_id/pages — the site's pages with where to edit and view each,
    # for Convert's Pages screen. POST so the signed body covers the request like every other call.
    class PagesController < BaseController
      LIMIT = 50
      # What a section looks like in Convert's page thumbnails, by its role or name in the Builder.
      SHAPES = {
        /nav/i => "nav", /hero|header/i => "hero", /pric/i => "price", /testimonial|quote/i => "quote", /faq|question/i => "faq",
        /form|contact/i => "form", /cta|call to action|footer/i => "cta", /feature|benefit|service|team|gallery|stat|card/i => "cards"
      }.freeze

      def index
        link = Convert::SiteLink.find_by!(site_id: params[:site_id])
        pages = Page.where(site_id: link.site_id, template_for: nil)
        render_ok({
          total: pages.count,
          pages: pages.order(updated_at: :desc).limit(LIMIT).map { |page|
            {
              id: page.id, title: page.title, status: page.status, updated_at: page.updated_at.iso8601,
              url: page.url, edit_path: PageStarters.edit_path(page), outline: outline(page)
            }
          }
        })
      end

      private

      def outline(page)
        block = (page.editing_blocks.presence || page.content_blocks).find { |entry| entry["type"] == "page_builder" }
        layers = Array(block&.dig("data", "store", "children"))
        return page.blank_canvas? ? [] : %w[text text] if layers.empty?

        layers.first(5).map do |layer|
          name = "#{layer.dig("settings", "role")} #{layer.dig("settings", "label")} #{layer["type"]}"
          SHAPES.find { |pattern, _| name.match?(pattern) }&.last || "text"
        end
      end
    end
  end
end
