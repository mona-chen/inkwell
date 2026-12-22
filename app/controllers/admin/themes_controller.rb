module Admin
  class ThemesController < BaseController
    require_admin_capability! :manage_themes, :manage_site

    require_site_capability! :theme_install, only: %i[import]
    require_site_capability! :theme_delete, only: %i[destroy]

    def index
      @themes = Theme.discover
      @active_theme = Current.site.active_theme
      visible_releases = Current.site.theme_repository_sources.pluck(:installed_slug).compact + [@active_theme]
      managed_releases = ThemeRepositorySource.pluck(:releases).flat_map { |releases| releases.map { |release| release["slug"] } }
      @themes.reject! { |theme| managed_releases.include?(theme[:slug]) && !visible_releases.include?(theme[:slug]) }
      render Admin::ThemesPage.new(themes: @themes, active_theme: @active_theme, tab: params[:tab], install_method: params[:method])
    end

    # Theme packages contain server-side templates; importing is a platform-admin action.
    def import
      return head :forbidden unless current_user.admin?
      upload = params[:archive]
      raise ThemePackages::Invalid, "Choose a ZIP archive" unless upload.respond_to?(:tempfile)
      raise ThemePackages::Invalid, "Archive exceeds 200 MB" if upload.size > ThemePackages::Importer::MAX_BYTES
      slug = params[:slug].presence || File.basename(upload.original_filename, ".zip").parameterize
      manifest = ThemePackages::Importer.new.import_zip!(upload.tempfile.path, slug: slug, spa: ActiveModel::Type::Boolean.new.cast(params[:spa]))
      redirect_to admin_themes_path, notice: "Imported #{manifest.fetch('name')}. Review dependencies and preview before activating."
    rescue ThemePackages::Invalid, Errno::ENOENT => error
      redirect_to admin_themes_path, alert: error.message
    end

    def activate
      ThemeRuntime::Releases.activate!(site: Current.site, slug: params[:id])
      redirect_to admin_themes_path, notice: "Theme activated."
    rescue ThemeRuntime::Releases::Disallowed => error
      deny_site_capability!(:theme_install, error.message)
    rescue ThemeRuntime::Releases::Error => error
      redirect_to admin_themes_path, alert: error.message
    end

    def destroy
      return head :forbidden unless current_user.admin?
      ThemePackages::Remover.new.remove!(params[:id])
      redirect_to admin_themes_path, notice: "Theme deleted. Linked automatic deployments are paused; manual Sync can reinstall it."
    rescue ThemePackages::Invalid => error
      redirect_to admin_themes_path, alert: error.message
    end

    # Renders the live site in an iframe with ?preview_theme=<slug> so admins can preview
    # a theme without switching the live site (SiteController honors this param for admins).
    def preview
      return head :not_found unless ThemeManager.available.include?(params[:id])
      if (runtime = ThemePackages::Runtime.for(params[:id])) && runtime.readiness_errors.any?
        return redirect_to admin_themes_path, alert: runtime.readiness_errors.join(". ")
      end
      @slug = params[:id]
      render Admin::ThemePreviewPage.new(slug: @slug)
    end
  end
end
