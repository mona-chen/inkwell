class ApplicationController < ActionController::Base
  include Pundit::Authorization
  include AppliesPublicCustomization
  include SiteCapabilityGate

  before_action :set_current_attributes
  around_action :set_time_zone

  rescue_from Pundit::NotAuthorizedError, with: :render_forbidden
  # Missing records (bad slugs, unpublished posts) and unknown actions get a proper 404 —
  # never the debugger/exception page. Public controllers render a themed page (theme is
  # already activated for the request); admin overrides with a plain 404.
  rescue_from ActiveRecord::RecordNotFound, AbstractController::ActionNotFound, ActionController::UnknownFormat, with: :render_not_found

  # Send admins to the dashboard after signing in; everyone else to the public home.
  def after_sign_in_path_for(resource)
    resource&.can_access_admin?(Current.site) ? admin_root_path : root_path
  end

  def after_sign_out_path_for(_resource_or_scope)
    new_user_session_path
  end

  def default_url_options
    options = @theme_preview ? { preview_theme: @current_theme } : {}
    options[:theme_defaults] = "1" if preview_theme_defaults?
    super.merge(options)
  end

  def preview_theme_defaults?
    @theme_preview && (params[:theme_defaults] == "1" || params[:theme_home] == "1")
  end

  private

  # Single-site default: resolve the site from the Multisite middleware when it's installed,
  # otherwise fall back to the default site (or the first one). `||=` preserves whatever the
  # middleware already set on Current.site — this is the multisite entry point.
  def set_current_attributes
    Current.site ||= resolve_current_site
    Current.user = current_user if respond_to?(:current_user)
  end

  def resolve_current_site
    if defined?(Multisite::SiteResolver)
      site_id = request.env["multisite.site_id"]
      return Site.find_by(id: site_id) if site_id
    end
    Site.find_by(is_default: true) || Site.first
  rescue ActiveRecord::StatementInvalid
    Site.first
  end

  def set_time_zone(&block)
    Time.use_zone(Current.site&.setting("timezone", "UTC"), &block)
  end

  def render_forbidden
    render plain: "Forbidden", status: :forbidden
  end

  # Themed "errors/not_found" for HTML requests (falls back to a core template if the theme
  # doesn't ship one); plain 404 for JSON/API requests.
  def render_not_found
    respond_to do |format|
      format.html do
        document = Inkwell::Hooks.filter(:not_found_document, nil, site: Current.site)
        if document.present?
          render html: document.html_safe, layout: false, status: :not_found
        else
          render "errors/not_found", status: :not_found
        end
      end
      format.any { head :not_found }
    end
  end
end
