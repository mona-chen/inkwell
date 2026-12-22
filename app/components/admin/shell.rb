module Admin
  # The authenticated admin frame. Navigation data stays application-owned while
  # the Ink shell owns the responsive chrome and focus boundaries.
  class Shell < ApplicationComponent
    ICONS = {
      "home" => :home,
      "document-text" => :file_text,
      "document" => :file,
      "photo" => :image,
      "chat-bubble-left" => :message_circle,
      "bars-3" => :menu,
      "paint-brush" => :palette,
      "palette" => :palette,
      "puzzle-piece" => :puzzle,
      "cog-6-tooth" => :settings,
      "envelope" => :mail,
      "at-symbol" => :at_sign,
      "users" => :users,
      "magnifying-glass" => :search,
      "layout" => :layout_dashboard,
      "globe" => :globe_2,
      "blocks" => :blocks,
      "code" => :code,
      "webhook" => :webhook,
      "default" => :circle
    }.freeze

    # Sidebar structure. An item may be a leaf (path + icon) or a parent with `children`.
    # Plugins contribute items/children via Inkwell::Plugin#register_admin_nav.
    GROUPS = [
      {
        label: "Content",
        items: [
          { label: "Posts", path: "/admin/posts", icon: "document-text" },
          { label: "Pages", path: "/admin/pages", icon: "document" },
          { label: "Media", path: "/admin/media", icon: "photo" },
          { label: "Comments", path: "/admin/comments", icon: "chat-bubble-left" }
        ]
      },
      {
        label: "Site design",
        items: [
          { label: "Site design", path: "/admin/design", icon: "palette" }
        ]
      },
      {
        label: "Tools",
        items: [
          { label: "Import website", path: "/admin/website_imports", icon: "globe", capability: :raw_html_server }
        ]
      },
      {
        label: "Administration",
        items: [
          { label: "Users", path: "/admin/users", icon: "users" },
          { label: "Settings", path: "/admin/settings", icon: "cog-6-tooth" },
          { label: "Plugins", path: "/admin/plugins", icon: "puzzle-piece", capability: :plugin_management }
        ]
      },
      {
        label: "Help",
        items: [
          { label: "Documentation", path: "/docs", icon: "document" },
          { label: "API reference", path: "/docs/api", icon: "code" }
        ]
      }
    ].freeze

    # Builds the sidebar groups (owned by the app, extended by plugins). Shared by
    # Admin::Layout (the live admin shell) and Admin::Shell.
    #
    # Plugin items merge into their target section; with `parent:` they attach beneath an
    # existing item (e.g. Appearance), and `children:` nests further items.
    def self.build_nav_groups(user:, pending_count: 0, site: nil, experience: nil)
      site ||= (defined?(Current) ? Current.site : nil)
      experience ||= Inkwell::AdminExperience.for(site: site, user: user)
      groups = build_raw_nav_groups(user: user, pending_count: pending_count, site: site)
      merged = {}
      groups.each do |label, items|
        visible = filter_nav_items(items, experience: experience, user: user, site: site)
        next if visible.empty?

        (merged[experience.group_label(label)] ||= []).concat(visible)
      end
      merged.to_a
    end

    # Drops items the experience hides or the user can't open (editors only reach the
    # editor allow-list), and applies experience-specific labels.
    def self.filter_nav_items(items, experience:, user:, site:)
      items.filter_map do |item|
        next if item[:path].present? && (experience.hidden_path?(item[:path]) || experience.nav_hidden_path?(item[:path]))
        next if item[:path].present? && !nav_path_allowed?(item[:path], user: user, site: site)

        children = item[:children] ? filter_nav_items(item[:children], experience: experience, user: user, site: site) : nil
        item.merge(label: experience.nav_label(item[:path], item[:label]), children: children.presence).compact
      end
    end

    def self.nav_path_allowed?(path, user:, site:)
      return true unless user.respond_to?(:editor_admin?) && user.editor_admin?(site)

      controller = path.to_s.sub(%r{\A/}, "").split("/").first(2).join("/")
      Admin::BaseController::EDITOR_CONTROLLERS.include?(controller)
    end

    def self.build_raw_nav_groups(user:, pending_count: 0, site: nil)
      groups = GROUPS.filter_map do |group|
        items = group[:items].filter_map { |item| build_nav_item(item, user: user, pending_count: pending_count, site: site) }
        [ group[:label], items ] if items.any?
      end

      Inkwell::PluginManager.admin_nav_items.each do |nav|
        item = build_nav_item(nav, user: user, pending_count: pending_count, site: site)
        next unless item

        section = { "Publish" => "Content", "Site" => "Site design", "Extensions" => "Tools", "Workspace" => "Administration" }.fetch(nav[:section].to_s, nav[:section].presence || "Tools")
        next if nav[:path] == "/builder"
        section = "Tools" if nav[:path].to_s.start_with?("/plugins/seo_toolkit")
        target = groups.find { |label, _items| label == section }
        target ||= (groups << [ section, [] ]).last

        if nav[:parent].present? && (parent = find_nav_item(target[1], nav[:parent].to_s))
          (parent[:children] ||= []) << item
        else
          target[1] << item
        end
      end

      groups
    end

    def self.build_nav_item(item, user:, pending_count: 0, site: nil)
      return nil if item[:admin_only] && !user&.admin?
      # Capability-gated items are hidden on customer sites whose tier disables them.
      return nil if item[:capability].present? && site && !site.capability?(item[:capability])
      if item[:visible].respond_to?(:call)
        return nil unless item[:visible].call(site: site, user: user)
      end

      children = Array(item[:children]).filter_map { |child| build_nav_item(child, user: user, pending_count: pending_count, site: site) }
      badge = item[:label] == "Comments" && pending_count.to_i.positive? ? pending_count : nil
      {
        label: item[:label],
        path: item[:path],
        icon: icon_name(item[:icon]),
        badge: badge,
        children: children.presence
      }.compact
    end

    def self.icon_name(name)
      mapped = ICONS[name.to_s] || name.to_s.tr("-", "_").to_sym
      LucideRails::IconProvider.icon(mapped.to_s.tr("_", "-"))
      mapped
    rescue ArgumentError
      :puzzle
    end

    def self.find_nav_item(items, label)
      items.each do |item|
        return item if item[:label] == label

        found = find_nav_item(Array(item[:children]), label)
        return found if found
      end
      nil
    end

    def initialize(title:, user:, current_site:, content:)
      @title = title
      @user = user
      @current_site = current_site
      @content = content
      @nav_groups = build_nav_groups
    end

    def view_template
      html lang: "en", data: { theme: "light" } do
        head do
          meta charset: "utf-8"
          meta name: "viewport", content: "width=device-width,initial-scale=1"
          title { "#{@title} — Inkwell Admin" }
          csrf_meta_tags
          csp_meta_tag
          stylesheet_link_tag "ink", "data-turbo-track": "reload"
          stylesheet_link_tag "tailwind", "data-turbo-track": "reload"
          stylesheet_link_tag "application", "data-turbo-track": "reload"
          javascript_importmap_tags
        end
        body do
          render_flash
          render Ink::Shell.new do |shell|
            shell.navigation do
              render Navigation.new(groups: @nav_groups, user: @user, current_site: @current_site)
            end
            shell.topbar do
              render Topbar.new(title: @title, user: @user, current_site: @current_site)
            end
            shell.main do
              div(class: "p-6") { plain @content }
            end
          end
        end
      end
    end

    private

    def render_flash
      return unless flash.any?
      render Ink::Flash.new(flash)
    end

    def build_nav_groups
      self.class.build_nav_groups(user: @user, pending_count: Comment.joins(:post).where(posts: { site_id: @current_site&.id }).pending.count, site: @current_site)
    end
  end
end
