# frozen_string_literal: true

module Convert
  module Api
    # POST /convert/api/sites/:site_id/pages — the site's pages with where to edit and view each,
    # for Convert's Pages screen. POST so the signed body covers the request like every other call.
    class PagesController < BaseController
      LIMIT = 50

      def index
        link = Convert::SiteLink.find_by!(site_id: params[:site_id])
        pages = Page.where(site_id: link.site_id, template_for: nil)
        render_ok({
          total: pages.count,
          pages: pages.order(updated_at: :desc).limit(LIMIT).map { |page|
            {
              id: page.id, title: page.title, status: page.status, updated_at: page.updated_at.iso8601,
              url: page.url, edit_path: PageStarters.edit_path(page)
            }
          }
        })
      end
    end
  end
end
