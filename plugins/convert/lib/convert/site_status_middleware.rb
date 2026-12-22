# frozen_string_literal: true

module Convert
  # Public pages for a suspended or deleted Convert site return a clear 503 page.
  # Admin paths continue to the application so Convert::AccessGate can block non-trusted
  # users with a clear 403 message (while trusted platform admins can still recover the
  # site). Runs after Multisite::SiteResolver when present so it can override the site
  # resolved for a deactivated (deleted) linked site.
  #
  # Addresses on the customer sites domain that belong to no site get a 404 page. Without
  # this they would fall back to the platform's own site, sign-in page included.
  class SiteStatusMiddleware
    PASS_THROUGH_PREFIXES = %w[
      /admin /builder /plugins /users /convert /mcp
      /assets /page_builder_assets /page_builder_theme /rails/active_storage
    ].freeze

    def initialize(app)
      @app = app
    end

    def call(env)
      request = ActionDispatch::Request.new(env)
      return html_response(404, Convert::PublicPages.unclaimed(request.host)) if unclaimed_host?(request)

      site, link = blocked_site_for(request)
      return @app.call(env) unless site && link

      env["multisite.site_id"] = site.id
      Current.site = site
      set_current = true

      if pass_through?(request.path)
        @app.call(env)
      else
        body = Convert::StatusPage.html(link_status: link.status, public: true, return_url: link.effective_convert_url)
        html_response(503, body)
      end
    ensure
      Current.reset if set_current
    end

    private

    def html_response(status, body)
      [ status, { "Content-Type" => "text/html; charset=utf-8", "Content-Length" => body.bytesize.to_s, "Cache-Control" => "no-store" }, [ body ] ]
    end

    def unclaimed_host?(request)
      base = Convert::Config.platform_enabled? && Convert::Config.configured_sites_domain
      return false unless base && request.host.to_s.downcase.end_with?(".#{base}")

      find_site_by_host(request).nil?
    rescue ActiveRecord::ActiveRecordError
      false
    end

    def blocked_site_for(request)
      site = Current.site
      if site && site.respond_to?(:convert_site_link)
        link = site.convert_site_link
        return [ site, link ] if link && !link.active?
        return nil if link && matches_site_host?(site, request)
      end

      candidate = find_site_by_host(request)
      return nil unless candidate && candidate != site && candidate.respond_to?(:convert_site_link)

      link = candidate.convert_site_link
      return nil unless link && !link.active?

      [ candidate, link ]
      rescue ActiveRecord::StatementInvalid, NoMethodError
      nil
    end

    def matches_site_host?(site, request)
      host = request.host.to_s.downcase
      site.domain.to_s.downcase == host ||
        (site.subdomain.present? && host.start_with?("#{site.subdomain.to_s.downcase}."))
    end

    def find_site_by_host(request)
      host = request.host.to_s.downcase
      return nil if host.blank?

      Site.find_by(domain: host) ||
        Site.find_by(domain: request.host_with_port) ||
        find_custom_domain_site(host) ||
        find_subdomain_site(host)
    end

    def find_custom_domain_site(host)
      return nil unless defined?(Multisite::SiteCustomDomain)

      Multisite::SiteCustomDomain.find_by(domain: host)&.site
    rescue ActiveRecord::StatementInvalid, NameError
      nil
    end

    def find_subdomain_site(host)
      [ Convert::Config.sites_domain, Site.multisite_base_domain ].compact.uniq.each do |base|
        next unless host.end_with?(".#{base}")

        subdomain = host.delete_suffix(".#{base}")
        next if subdomain.blank?

        site = Site.find_by(subdomain: subdomain)
        return site if site
      end
      nil
    end

    def pass_through?(path)
      PASS_THROUGH_PREFIXES.any? { |prefix| path.start_with?(prefix) }
    end
  end
end
