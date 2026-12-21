# frozen_string_literal: true

module Convert
  # Blocks admin access for non-trusted users (and serves 503 for any public request that
  # slips past the middleware) while a linked site is suspended or deleted. Platform
  # super-admins remain able to sign in and recover the site.
  module AccessGate
    extend ActiveSupport::Concern

    included do
      before_action :enforce_convert_site_access
      before_action :issue_convert_visitor_cookie
    end

    private

    def enforce_convert_site_access
      site = convert_current_site
      return if site.blank? || !site.respond_to?(:convert_site_link)

      link = site.convert_site_link
      return if link.blank? || link.active?
      # SSO and events endpoints have their own inactive-link responses (403 page and
      # ignored beacon respectively); only the admin settings page uses the admin gate.
      return if controller_path.start_with?("convert/") && controller_path != "convert/settings"

      if convert_admin_request?
        return if convert_auth_controller?
        return if current_user.nil?
        return if current_user.admin?

        if convert_json_request?
          render json: { ok: false, error: convert_blocked_message(link), status: link.status }, status: :forbidden
        else
          render html: Convert::StatusPage.html(
            link_status: link.status, public: false, return_url: link.effective_convert_url
          ).html_safe, status: :forbidden, content_type: "text/html"
        end
      else
        render html: Convert::StatusPage.html(
          link_status: link.status, public: true, return_url: link.effective_convert_url
        ).html_safe, status: :service_unavailable, content_type: "text/html"
      end
    end

    def convert_admin_request?
      controller_path == "convert/settings" ||
        controller_path.start_with?("admin/", "page_builder/", "multisite/", "users/") ||
        request.path.start_with?("/admin", "/builder")
    end

    def convert_auth_controller?
      controller_path == "users/sessions" || controller_path == "users/passwords" || controller_path == "users/registrations"
    end

    def convert_json_request?
      request.format.json? || request.content_type.to_s.include?("json") || controller_path.start_with?("page_builder/")
    end

    def convert_blocked_message(link)
      label = link.suspended? ? "suspended" : "unavailable"
      "This site is #{label}. Admin access is disabled until it is reactivated in Convert."
    end

    def issue_convert_visitor_cookie
      return unless convert_public_controller?

      site = convert_current_site
      link = site.respond_to?(:convert_site_link) ? site.convert_site_link : nil
      return unless link&.active?

      token = cookies[:ink_vt].to_s
      return if token.match?(/\A[0-9a-f]{32}\z/i)

      cookies[:ink_vt] = {
        value: SecureRandom.hex(16),
        expires: 1.year.from_now,
        same_site: :lax,
        httponly: false
      }
    end

    def convert_public_controller?
      %w[site posts pages authors theme_sites].include?(controller_path)
    end

    def convert_current_site
      Current.site || begin
        site_id = request.env["multisite.site_id"]
        site = (Site.find_by(id: site_id) if site_id) || Site.find_by(is_default: true) || Site.first
        Current.site = site if site
        site
      rescue ActiveRecord::StatementInvalid
        nil
      end
    end
  end
end
