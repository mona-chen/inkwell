# frozen_string_literal: true

module Convert
  module Api
    class SitesController < BaseController
      def create
        result = Convert::SiteProvisioner.new(json_body!).call
        render_ok(
          {
            site_id: result.site.id,
            domain: result.site.domain,
            admin_url: admin_url_for(result.site)
          },
          status: result.created ? :created : :ok
        )
      rescue Convert::SiteProvisioner::Invalid => error
        render_error(error.message, status: :unprocessable_entity)
      end

      def update_entitlements
        payload = json_body!
        entitlements = payload["entitlements"]
        return render_error("entitlements must be an object", status: :unprocessable_entity) unless entitlements.is_a?(Hash)

        link = find_link!
        Convert::Entitlements.update!(link, entitlements)
        render_ok
      end

      def update_status
        payload = json_body!
        link = find_link!
        status = payload["status"].to_s
        return render_error("invalid status", status: :unprocessable_entity) unless Convert::SiteLink::STATUSES.include?(status)

        Convert::SiteProvisioner.apply_status!(link, status)
        render_ok
      end

      def rotate
        payload = json_body!
        link = find_link!
        attributes = {}
        attributes[:convert_api_key] = payload["convert_api_key"].to_s if payload["convert_api_key"].to_s.present?
        attributes[:site_secret] = payload["site_secret"].to_s if payload["site_secret"].to_s.present?
        return render_error("no credentials provided", status: :unprocessable_entity) if attributes.empty?

        link.update!(attributes)
        render_ok
      end

      private

      def find_link!
        Convert::SiteLink.find_by!(site_id: params[:site_id])
      end

      def admin_url_for(site)
        "#{request.protocol}#{site.domain}/admin"
      end
    end
  end
end
