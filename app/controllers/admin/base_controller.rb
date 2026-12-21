module Admin
  class BaseController < ApplicationController
    layout "admin"
    before_action :authenticate_user!
    before_action :require_admin_access!

    # Restrict an admin controller to platform admins or users holding one of the
    # listed role capabilities. Renders 403 so editors get a clear denial instead of a
    # redirect loop back to the dashboard.
    def self.require_admin_capability!(*capabilities, only: nil, except: nil)
      before_action(only: only, except: except) { enforce_admin_capability!(*capabilities) }
    end

    private

    # Role capabilities describe what a user can do; site membership describes where.
    # Both must agree, so a signed-in user from another tenant cannot act on Current.site.
    def require_admin_access!
      allowed = current_user&.can_access_admin?(Current.site)
      redirect_to main_app.root_path, alert: "Not authorized" unless allowed
    end

    def enforce_admin_capability!(*capabilities)
      return true if current_user&.admin?
      return true if capabilities.any? { |capability| current_user&.can?(capability) }

      render plain: "Forbidden", status: :forbidden
      false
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
