# frozen_string_literal: true

module Convert
  class Engine < ::Rails::Engine
    include Inkwell::Plugin
    isolate_namespace Convert

    plugin_name "Convert"
    plugin_slug "convert"
    plugin_description "Connect Inkwell sites to Convert Pages: provisioning, SSO, entitlements, visitor events, and Convert forms."
    plugin_version "1.0.0"

    register_admin_nav(
      label: "Convert",
      path: "/convert/settings",
      icon: "globe",
      section: "Extensions",
      visible: ->(site:, **) { site.present? && site.respond_to?(:convert_site_link) && site.convert_site_link.present? }
    )

    initializer "convert.site_status_middleware", after: "multisite.middleware" do |app|
      anchor = defined?(Multisite::SiteResolver) ? Multisite::SiteResolver : ActionDispatch::Session::CookieStore
      app.middleware.insert_after anchor, Convert::SiteStatusMiddleware
    end

    initializer "convert.access_gate" do
      ActiveSupport.on_load(:action_controller_base) do
        include Convert::AccessGate unless self < Convert::AccessGate
      end
    end

    config.to_prepare do
      Site.include Convert::SiteLinkable unless Site < Convert::SiteLinkable
      Page.include Convert::PageLimits unless Page < Convert::PageLimits
      if defined?(Multisite::SiteCustomDomain)
        Multisite::SiteCustomDomain.include Convert::SiteCustomDomainLimit unless Multisite::SiteCustomDomain < Convert::SiteCustomDomainLimit
      end
    end

    def on_activate
      Convert::PlatformExperience.register!(plugin_slug)
      Inkwell::Hooks.on_filter(:builder_data_sources, source: plugin_slug) do |sources|
        Convert::DataSources.register!(sources)
      end
      Inkwell::Hooks.on_filter(:builder_sample_data, source: plugin_slug) do |data, site:|
        data.merge("utm" => {
          "source" => "newsletter", "medium" => "email", "campaign" => "launch",
          "term" => "spring", "content" => "button"
        })
      end
      Inkwell::Hooks.on_filter(:builder_client_config, source: plugin_slug) do |config|
        link = Current.site.respond_to?(:convert_site_link) ? Current.site.convert_site_link : nil
        next config unless link&.active?

        config.merge(
          "convert" => { "url" => link.effective_convert_url.to_s, "enabled" => true },
          "hiddenArchetypes" => %w[blogList blogPost profile],
          "hiddenElements" => %w[query-loop post-content]
        )
      end
      # Only Convert sites have somewhere to send a sign-up form.
      Inkwell::Hooks.on_filter(:page_starters, source: plugin_slug) do |starters, site:|
        link = site.respond_to?(:convert_site_link) ? site.convert_site_link : nil
        next starters unless link&.active?

        lead = { key: "lead", label: "Lead capture", description: "One offer and a Convert form to collect sign-ups.", shape: %w[center form cards], group: "campaign" }
        starters.flat_map { |starter| starter[:key] == "landing" ? [ starter, lead ] : [ starter ] }
      end
      Inkwell::Hooks.on_filter(:starter_home_document, source: plugin_slug) do |document, site:|
        document || Convert::PublicPages.starter_home(site)
      end
      Inkwell::Hooks.on_filter(:not_found_document, source: plugin_slug) do |document, site:|
        document || Convert::PublicPages.missing_page(site)
      end
      Inkwell::Hooks.on_filter(:body_scripts, source: plugin_slug, priority: 20) do |html, site:|
        link = site.respond_to?(:convert_site_link) ? site.convert_site_link : nil
        next html unless link&.active?

        html + Convert::PublicScripts.visitor_script
      end
      Inkwell::Hooks.on_filter(:public_document_applies, source: plugin_slug) do |value, site:|
        link = site.respond_to?(:convert_site_link) ? site.convert_site_link : nil
        value || (link.present? && link.active?)
      end
      # Funnels: tell Convert when a known visitor reaches a funnel step, so automations can
      # start on "Funnel step viewed". Anonymous visitors never leave Inkwell.
      Inkwell::Hooks.on_action(:funnel_step_viewed, source: plugin_slug) do |step:, visitor_token:, site:, cookies:|
        Convert::FunnelEvents.relay(step: step, visitor_token: visitor_token, site: site, cookies: cookies)
      end
      Inkwell::Hooks.on_filter(:public_document, source: plugin_slug) do |document, site:, controller:, request:|
        Convert::PublicDocument.apply!(document, site: site, controller: controller, request: request)
      end
    end

    def on_deactivate
      Inkwell::Hooks.remove_source!(plugin_slug)
    end
  end
end
