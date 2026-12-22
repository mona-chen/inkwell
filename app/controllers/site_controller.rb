# The public front-of-site controller: home page, and it's where ThemeManager gets engaged
# for every non-admin request.
class SiteController < ApplicationController
  include RendersPublicPage

  before_action :activate_theme

  def home
    runtime = ThemePackages::Runtime.for(@current_theme)

    if @theme_preview
      return if runtime&.render(self, "/")

      @posts = Current.site.posts.published.recent.includes(:author, :terms).limit(10)
      return render "site/home"
    end

    # Route precedence: native Inkwell pages beat the active theme's declared
    # route. A theme can never shadow the configured front page.
    if Current.site.front_page?
      render_public_page(Current.site.front_page)
      return
    end

    imported_home = Current.site.pages.published.find_by(public_path: "/")
    return render_public_page(imported_home) if imported_home

    return if runtime&.render(self, "/")

    # A plugin can supply the homepage of a site that has none yet (complete HTML document).
    starter = Inkwell::Hooks.filter(:starter_home_document, nil, site: Current.site)
    return render html: starter.html_safe, layout: false if starter.present?

    @posts = Current.site.posts.published.recent.limit(10)
    @head_meta = Inkwell::Hooks.filter(:head_meta, [], post: nil)
    render "site/home"
  end

  def feed
    @posts = Current.site.posts.published.recent.limit(20)
    render xml: render_to_string(partial: "site/feed", formats: [:xml]), layout: false
  end

  def sitemap
    head :not_found and return unless Current.site.setting("seo_enable_sitemap", "1") == "1"

    @posts = Current.site.posts.published.order(published_at: :desc)
    @pages = Current.site.pages.where(template_for: nil).published.ordered
    @theme_routes = ThemeRoute.active_for(Current.site).sitemap.ordered.reject { |route| route.path.include?(":") || route.path == "/" || route.robots.to_s.include?("noindex") }
    render xml: render_to_string(partial: "site/sitemap", formats: [:xml]), layout: false
  end

  private

  def activate_theme
    preview_theme = params[:preview_theme] if current_user&.admin?
    ThemeManager.activate_for_request!(self, preview_theme || Current.site.active_theme, preview: preview_theme.present?)
  end
end
