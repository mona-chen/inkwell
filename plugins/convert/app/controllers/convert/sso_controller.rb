# frozen_string_literal: true

module Convert
  # GET /convert/sso?token=... — single sign-on from Convert into the site's editor.
  class SsoController < ApplicationController
    def show
      result = Convert::SsoVerifier.verify(token: params[:token], site: Current.site)
      return render_failure(result.link) unless result.ok?

      user = Convert::SsoUsers.find_or_create!(site: Current.site, payload: result.payload)
      sign_out(:user) if user_signed_in? && current_user != user
      sign_in(user)
      redirect_to safe_return_to(result.payload["return_to"])
    rescue ActiveRecord::RecordInvalid, ActiveRecord::RecordNotUnique, ArgumentError
      render_failure(Current.site&.convert_site_link)
    end

    private

    def render_failure(link)
      return_url = link&.effective_convert_url
      render html: Convert::StatusPage.sso_failure(return_url: return_url).html_safe,
             status: :forbidden, content_type: "text/html"
    end

    # Only same-origin relative admin paths are accepted; anything else falls back to /admin.
    def safe_return_to(value)
      candidate = value.to_s
      return "/admin" unless candidate.start_with?("/admin")
      return "/admin" if candidate.start_with?("//") || candidate.include?("\\") || candidate.match?(/[\r\n\0]/)

      uri = URI.parse(candidate)
      path = uri.path.to_s
      return "/admin" unless uri.scheme.nil? && uri.host.nil? && (path == "/admin" || path.start_with?("/admin/"))

      candidate
    rescue URI::InvalidURIError
      "/admin"
    end
  end
end
