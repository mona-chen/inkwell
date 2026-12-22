# frozen_string_literal: true

module Convert
  # Makes a Convert-linked site's admin part of the Ruut platform rather than a separate
  # product: Convert's brand, type and colour (see platform_ruut.css), a workspace header
  # that leads back to Convert, links into the Convert features a page builder needs, and
  # only the parts of Inkwell that serve landing pages and funnels.
  #
  # Blog features (posts, comments, taxonomies), Inkwell's own team management and developer
  # surfaces are hidden — Convert is the system of record for people and access, and blog
  # tools will come back behind an entitlement when Pages grows into full websites.
  module PlatformExperience
    HIDDEN_PATHS = %w[
      /admin/posts /admin/comments /admin/taxonomies /admin/users /admin/templates /admin/widgets
      /admin/themes /admin/plugins /admin/website_imports /admin/api_tokens /admin/agent_credentials
      /admin/live_plugins /admin/github_connections /admin/theme_repository_sources
      /docs /plugins/convert /plugins/ai_writer/settings
    ].freeze

    # Plan details stay reachable from the Pages home; the sidebar doesn't need them.
    NAV_HIDDEN_PATHS = %w[/convert/settings].freeze

    NAV_LABELS = {
      "/admin/design" => "Brand & design",
      "/admin/settings" => "Site settings"
    }.freeze

    CONVERT_MARK = <<~SVG.freeze
      <svg viewBox="0 0 242 241" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect x="61.2137" width="59.5593" height="61.2137" fill="#A855F7"/><rect y="61.2129" width="59.5593" height="120.773" fill="#A855F7"/><rect x="60.3865" y="240.719" width="59.5593" height="120.773" transform="rotate(-90 60.3865 240.719)" fill="#A855F7"/><rect x="181.987" width="59.5593" height="61.2137" fill="#979797"/><rect x="181.987" y="120.773" width="59.5593" height="61.2137" fill="#A855F7"/></svg>
    SVG

    module_function

    def register!(plugin_slug)
      listeners = Inkwell::Hooks.registry[:filters][:admin_experience]
      return if listeners.any? { |listener| listener.source == plugin_slug }

      Inkwell::Hooks.on_filter(:admin_experience, source: plugin_slug) do |experience, site:, user: nil|
        link = site.respond_to?(:convert_site_link) ? site.convert_site_link : nil
        next experience unless link&.active?

        experience.merge(config_for(site, link))
      end
    end

    def config_for(site, link)
      convert = link.effective_convert_url.to_s.chomp("/")
      {
        platform: "ruut",
        product_name: "Ruut Pages",
        brand_title: site.name.presence || "Your workspace",
        brand_sub: plan_label(link),
        brand_href: "#{convert}/dashboard",
        brand_mark: CONVERT_MARK,
        back_link: { label: "Back to Convert", href: "#{convert}/pages" },
        help_links: [
          { label: "Forms", href: "#{convert}/forms", icon: :clipboard_list, external: true },
          { label: "Automations", href: "#{convert}/automations", icon: :workflow, external: true },
          { label: "Contacts", href: "#{convert}/contact_lists", icon: :users, external: true }
        ],
        help_links_label: "In Convert",
        hidden_paths: HIDDEN_PATHS,
        nav_hidden_paths: NAV_HIDDEN_PATHS,
        hidden_create_items: [ "New post" ],
        hidden_message: "That isn't part of Ruut Pages. Your team, contacts and forms are managed in Convert.",
        nav_labels: NAV_LABELS,
        group_labels: { "Content" => "Build", "Site design" => "Site", "Administration" => "Site", "Tools" => "Site" },
        hidden_settings_sections: %w[discussion agents api maintenance],
        title_labels: { "Overview" => "Home", "Site design" => "Brand & design", "Settings" => "Site settings" },
        home: :pages,
        usage: ->(target) { usage_for(target, link) }
      }
    end

    def plan_label(link)
      plan = link.entitlement("plan").to_s.presence
      plan ? "#{plan.titleize} plan · Pages" : "Pages"
    end

    def usage_for(site, link)
      pages_used = site.pages.where(template_for: nil).where.not(status: "trashed").count
      domains_used = site.respond_to?(:custom_domains) ? site.custom_domains.count : 0
      {
        plan: link.entitlement("plan").to_s.presence,
        pages: [ pages_used, link.entitlement("max_pages") ],
        custom_domains: [ domains_used, link.entitlement("custom_domains") ],
        remove_branding: link.remove_branding?,
        custom_code: site.capability?(:custom_code),
        convert_url: link.effective_convert_url.to_s.chomp("/")
      }
    end
  end
end
