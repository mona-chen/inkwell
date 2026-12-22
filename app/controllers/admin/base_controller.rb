module Admin
  class BaseController < ApplicationController
    layout "admin"
    before_action :authenticate_user!
    before_action :require_admin_access!
    before_action :enforce_admin_experience!
    helper_method :admin_experience

    # Restrict an admin controller to platform admins or users holding one of the
    # listed role capabilities. Renders 403 so editors get a clear denial instead of a
    # redirect loop back to the dashboard.
    def self.require_admin_capability!(*capabilities, only: nil, except: nil)
      before_action(only: only, except: except) { enforce_admin_capability!(*capabilities) }
    end

    private

    # Role capabilities describe what a user can do; site membership describes where.
    # Both must agree, so a signed-in user from another tenant cannot act on Current.site.
    # Admin screens an editor-only user (see User#editor_admin?) may open. Everything
    # else is denied by default, so a new admin controller never leaks to editors.
    EDITOR_CONTROLLERS = %w[
      admin/dashboard admin/pages admin/media admin/profiles admin/post_revisions
      ai_writer/completions ai_writer/images ai_writer/web ai_writer/visual_reviews
      image_sources/searches funnels/funnels funnels/steps plugins/funnels convert/forms
    ].freeze

    def require_admin_access!
      allowed = current_user&.can_access_admin?(Current.site)
      return redirect_to(main_app.root_path, alert: "Not authorized") unless allowed
      return unless current_user.editor_admin?(Current.site)

      render plain: "Forbidden", status: :forbidden unless EDITOR_CONTROLLERS.include?(controller_path)
    end

    def admin_experience
      @admin_experience ||= Inkwell::AdminExperience.for(site: Current.site, user: current_user)
    end

    # Areas an experience hides (e.g. the blog for a Convert Pages site) are refused on the
    # server too, so a bookmarked or typed URL can't reach them.
    def enforce_admin_experience!
      return unless admin_experience.hidden_path?(request.path)

      respond_to do |format|
        format.html { redirect_to main_app.admin_root_path, alert: admin_experience.hidden_message }
        format.json { render json: { error: admin_experience.hidden_message }, status: :not_found }
        format.any { head :not_found }
      end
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
