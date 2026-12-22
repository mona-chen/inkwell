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
        brand: -> { render_workspace_brand },
        after_nav: (help_links.present? ? -> { render_help_links } : nil),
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

    def overview_label = "Home"

    def overview_icon = :layout_dashboard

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

    # The workspace identity block at the top of the sidebar, the same one Convert shows: the
    # site's mark, its name and a quiet second line. A platform (Ruut) supplies its own mark,
    # plan line and the way back to the rest of the platform beneath it.
    def render_workspace_brand
      title = @experience.ruut? ? @experience.brand_title : (@current_site&.name.presence || @experience.brand_title)
      sub = @experience.ruut? ? @experience.brand_sub : workspace_sub
      div(class: "platform-workspace") do
        a(href: @experience.brand_href, class: "platform-workspace-link", title: title) do
          span(class: "platform-workspace-mark#{" is-initials" if @experience.brand_mark.blank?}", aria: { hidden: true }) do
            if @experience.brand_mark.present?
              raw(safe(@experience.brand_mark))
            else
              plain initials(title)
            end
          end
          span(class: "platform-workspace-copy") do
            strong { title }
            small { sub }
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

    def workspace_sub
      host = @current_site&.domain.to_s.sub(/:\d+\z/, "")
      [@experience.brand_title, host.presence].compact.join(" · ")
    end

    def initials(text)
      text.to_s.split.map { |part| part[0] }.first(2).join.upcase.presence || "I"
    end

    def help_links
      return @experience.help_links if @experience.help_links.present?

      [
        { label: "View site", href: "/", icon: :external_link, external: true },
        { label: "Documentation", href: "/docs", icon: :book_open },
        { label: "API reference", href: "/docs/api", icon: :code }
      ]
    end

    def render_help_links
      div(class: "platform-help-links", data: { label: @experience.help_links_label }) do
        help_links.each do |link|
          a(href: link[:href], class: "platform-help-link#{" is-external" if link[:external]}", target: (link[:external] ? "_blank" : nil), rel: (link[:external] ? "noopener" : nil)) do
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
          div(class: "mt-0.5 truncate text-[11px] text-sidebar-foreground/42") { user_role_label }
        end
      end
    end

    def user_role_label
      return @user.role.name.to_s.tr("_", " ").capitalize if !@experience.ruut? && @user.respond_to?(:role) && @user.role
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
