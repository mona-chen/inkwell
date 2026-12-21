module Admin
  class BaseController < ApplicationController
    layout "admin"
    before_action :authenticate_user!
    before_action :require_admin_access!

    private

    # Role capabilities describe what a user can do; site membership describes where.
    # Both must agree, so a signed-in user from another tenant cannot act on Current.site.
    def require_admin_access!
      allowed = current_user && (current_user.admin? || (current_user.can?(:manage_site) && Current.site && current_user.manages_site?(Current.site)))
      redirect_to main_app.root_path, alert: "Not authorized" unless allowed
    end

    # Admin gets a plain 404 (the themed front-end page doesn't make sense in the dashboard).
    def render_not_found
      respond_to do |format|
        format.html { render plain: "Not found", status: :not_found }
        format.any { head :not_found }
      end
    end
  end
end
