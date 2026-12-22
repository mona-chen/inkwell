# frozen_string_literal: true

module Inkwell
  # Describes how the admin workspace presents itself for one site and user.
  #
  # Inkwell's own experience is the default. A plugin can replace it for the sites it owns
  # through the `:admin_experience` filter — the Convert plugin uses this to make a linked
  # site's admin look and behave like part of the Ruut platform (same brand, type, colour
  # and navigation as Convert) instead of a separate product.
  #
  #   Inkwell::Hooks.on_filter(:admin_experience, source: plugin_slug) do |experience, site:, user:|
  #     experience.merge(platform: "ruut", brand_title: site.name, hidden_paths: ["/admin/posts"])
  #   end
  #
  # Hidden paths are enforced server-side by Admin::BaseController, not only hidden in
  # navigation.
  class AdminExperience
    DEFAULTS = {
      platform: "inkwell",
      product_name: "Inkwell",
      brand_title: "Inkwell",
      brand_sub: "Studio",
      brand_href: "/admin",
      brand_mark: nil,            # trusted HTML for the brand mark; nil keeps the pen icon
      back_link: nil,             # { label:, href: } shown above navigation
      help_links: [],             # [{ label:, href:, icon:, external: }] in the sidebar footer
      help_links_label: "Help",   # heading above those links
      hidden_paths: [],           # admin paths this experience never shows or serves
      nav_hidden_paths: [],       # paths still served but left out of the sidebar
      hidden_create_items: [],    # labels removed from the topbar "New" menu
      hidden_message: "This area isn't available for this site.",
      nav_labels: {},             # { "/admin/design" => "Brand & design" }
      group_labels: {},           # { "Content" => "Build" }; groups that map to one label merge
      title_labels: {},           # { "Overview" => "Home" } for page titles and breadcrumbs
      hidden_settings_sections: [], # settings section keys this experience leaves out
      home: nil,                  # :pages renders the Pages home instead of the blog overview
      usage: nil                  # ->(site) { { pages: [used, limit], ... } }
    }.freeze

    attr_reader :site, :user

    def self.for(site:, user: nil)
      new(site: site, user: user)
    end

    def initialize(site:, user: nil)
      @site = site
      @user = user
      resolved = site ? Inkwell::Hooks.filter(:admin_experience, DEFAULTS.dup, site: site, user: user) : DEFAULTS.dup
      @config = DEFAULTS.merge(resolved.is_a?(Hash) ? resolved.symbolize_keys : {})
    end

    DEFAULTS.each_key do |key|
      define_method(key) { @config[key] }
    end

    def platform?(name)
      platform.to_s == name.to_s
    end

    def ruut?
      platform?("ruut")
    end

    # True when `path` (or a parent path) is hidden for this site.
    def hidden_path?(path)
      normalized = path.to_s.split("?").first.to_s.chomp("/")
      Array(hidden_paths).any? do |hidden|
        prefix = hidden.to_s.chomp("/")
        normalized == prefix || normalized.start_with?("#{prefix}/")
      end
    end

    def nav_hidden_path?(path)
      Array(nav_hidden_paths).any? { |prefix| path.to_s.split("?").first == prefix }
    end

    def nav_label(path, default)
      nav_labels.to_h.fetch(path, nav_labels.to_h.fetch(path.to_s, default))
    end

    def hidden_settings_section?(key)
      Array(hidden_settings_sections).map(&:to_s).include?(key.to_s)
    end

    def group_label(label)
      group_labels.to_h.fetch(label, label)
    end

    def title_for(title)
      title_labels.to_h.fetch(title.to_s, title)
    end

    def usage_for_site
      return {} unless usage.respond_to?(:call) && site

      usage.call(site) || {}
    rescue StandardError => e
      Rails.logger.warn("[Inkwell::AdminExperience] usage failed: #{e.class}: #{e.message}")
      {}
    end
  end
end
