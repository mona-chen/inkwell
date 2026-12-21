module ThemeRuntime
  # Explicit release lifecycle: activation, rollback, and route synchronization.
  # Preview/activation never run package scripts; builds are separate.
  class Releases
    class Error < StandardError; end
    # Raised when a customer-tier site tries to activate a theme outside its allow-list.
    class Disallowed < Error; end

    class << self
      def activate!(site:, slug:, build_routes: true)
        slug = slug.to_s
        raise Error, "Unknown theme release" unless ThemeManager.available.include?(slug)
        unless site.theme_activation_allowed?(slug)
          raise Disallowed,
            "Theme release \"#{slug}\" cannot be activated on this site. Customer-tier sites may only activate " \
            "allow-listed themes (#{Array(site.allowed_theme_releases).join(', ')}); theme installation and " \
            "release management are installation-wide admin actions."
        end

        runtime = ThemePackages::Runtime.for(slug)
        if runtime
          errors = runtime.readiness_errors
          raise Error, errors.join(". ") if errors.any?
        end

        previous = nil
        site.with_lock do
          previous = site.active_theme
          site.update!(active_theme: slug.to_s)
          site.set_setting!("previous_theme_release", previous) if previous.present? && previous != slug.to_s
        end
        ThemeRoutes::Synchronizer.new(site: site.reload, theme_slug: slug.to_s).sync! if build_routes
        { slug: slug.to_s, previous: previous }
      end

      def rollback!(site:)
        previous = site.setting("previous_theme_release")
        raise Error, "No previous theme release is available" if previous.blank?
        raise Error, "Previous release is no longer installed" unless ThemeManager.available.include?(previous)

        before = site.active_theme
        activate!(site: site, slug: previous).merge(rolled_back_from: before)
      end
    end
  end
end
