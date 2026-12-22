# frozen_string_literal: true

module Convert
  module Api
    # POST /convert/api/sites/:site_id/funnels — the site's funnels and their steps, for
    # Convert's automation builder (the "Funnel step viewed" trigger picker). POST so the
    # signed body covers the request like every other platform call.
    class FunnelsController < BaseController
      def index
        link = Convert::SiteLink.find_by!(site_id: params[:site_id])
        funnels = defined?(Funnels::Funnel) ? Funnels::Funnel.where(site_id: link.site_id).includes(:steps).order(:name) : []
        render_ok({ funnels: funnels.map { |funnel|
          {
            id: funnel.id, name: funnel.name, status: funnel.status,
            steps: funnel.steps.map { |step| { position: step.position, name: step.name, kind: step.kind } }
          }
        } })
      end
    end
  end
end
