module Admin
  class Navigation < ApplicationComponent
    def initialize(groups:, user:, current_site: nil, experience: nil)
      @groups = groups
      @user = user
      @current_site = current_site
      @experience = experience || Inkwell::AdminExperience.for(site: current_site, user: user)
    end

    def view_template
      render Ink::Navigation.new(
        groups: nav_items,
        brand_title: @experience.brand_title,
        brand_sub: @experience.brand_sub,
        brand: (@experience.ruut? ? -> { render_platform_brand } : nil),
        after_nav: (@experience.help_links.present? ? -> { render_help_links } : nil),
        footer: -> { render_user_footer }
      )
    end

    private

    def nav_items
      [{ label: nil, items: [{ label: overview_label, path: "/admin", icon: overview_icon, current: current?("/admin") }] }] +
        @groups.map do |(label, items)|
          { label: label, items: items.map { |item| nav_item(item) } }
        end
    end

    def overview_label
      @experience.ruut? ? "Home" : "Overview"
    end

    def overview_icon
      @experience.ruut? ? :layout_dashboard : :home
    end

    def nav_item(item)
      children = Array(item[:children]).map { |child| nav_item(child) }
      path = item[:path]
      current = path.present? && current?(path)
      current ||= path == "/admin/design" && design_prefixes.any? { |prefix| current?(prefix) }
      current ||= children.any? { |child| child[:current] } if children.any?

      attrs = { label: item[:label], path: path, icon: item[:icon], current: current }
      attrs[:badge] = item[:badge] if item[:badge]
      attrs[:children] = children if children.any?
      attrs
    end

    # Pages under Site design light it up, except ones that have their own nav entry.
    def design_prefixes
      %w[/admin/templates /admin/themes /admin/menus /admin/widgets].reject { |path| nav_has_path?(path) }
    end

    def nav_has_path?(path)
      @groups.any? { |(_label, items)| items.any? { |item| item[:path] == path } }
    end

    # Ruut platform header: the same workspace identity block Convert shows at the top of its
    # sidebar, with the way back to the rest of the platform directly beneath it.
    def render_platform_brand
      div(class: "platform-workspace") do
        a(href: @experience.brand_href, class: "platform-workspace-link", title: "Open #{@experience.brand_title} in Convert") do
          span(class: "platform-workspace-mark", aria: { hidden: true }) do
            if @experience.brand_mark.present?
              raw(safe(@experience.brand_mark))
            else
              render Ink::Icon.new(:layout_dashboard, size: :sm)
            end
          end
          span(class: "platform-workspace-copy") do
            strong { @experience.brand_title }
            small { @experience.brand_sub }
          end
        end
        if (back = @experience.back_link)
          a(href: back[:href], class: "platform-back-link") do
            render Ink::Icon.new(:arrow_left, size: :xs)
            span { back[:label] }
          end
        end
      end
    end

    def render_help_links
      div(class: "platform-help-links") do
        @experience.help_links.each do |link|
          a(href: link[:href], class: "platform-help-link", target: (link[:external] ? "_blank" : nil), rel: (link[:external] ? "noopener" : nil)) do
            render Ink::Icon.new(link[:icon] || :circle_help, size: :sm)
            span { link[:label] }
          end
        end
      end
    end

    def render_user_footer
      div(class: "flex items-center gap-3") do
        div(class: "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sidebar-accent text-sidebar-accent-foreground text-xs font-semibold") do
          (@user&.name.presence || "You").split.values_at(0, -1).uniq.map { |part| part.first }.join.upcase
        end
        div(class: "min-w-0 flex-1") do
          div(class: "truncate text-xs font-semibold text-sidebar-foreground") { @user&.name || "Admin" }
          div(class: "mt-0.5 truncate text-[11px] text-sidebar-foreground/42") { @experience.ruut? ? user_role_label : (@current_site&.name || "Inkwell") }
        end
      end
    end

    def user_role_label
      return "Owner" if @user&.can?(:manage_site)

      "Editor"
    end

    def current?(path)
      return current_path == path if path == "/admin"
      current_path == path || current_path.start_with?("#{path}/")
    end

    def current_path
      helpers.request.path
    end
  end
end
