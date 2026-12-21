module Ink
  class Navigation < Component
    # `brand:` and `after_nav:` are optional callables that replace the default brand block
    # and add content between the navigation and the footer (used by platform experiences).
    def initialize(groups:, brand_title: "Inkwell", brand_sub: "Studio", footer: nil, brand: nil, after_nav: nil)
      @groups = groups
      @brand_title = brand_title
      @brand_sub = brand_sub
      @footer = footer
      @brand = brand
      @after_nav = after_nav
    end

    def view_template
      div(class: "flex flex-col h-full bg-sidebar text-sidebar-foreground", data: { ink: "app-navigation" }) do
        @brand ? @brand.call : render_brand
        nav(class: "flex flex-1 flex-col gap-0.5 overflow-y-auto px-2.5 pb-3 pt-1", aria: { label: "Workspace navigation" }) do
          @groups.each do |group|
            render_group(group)
          end
        end
        @after_nav&.call
        render_footer if @footer
      end
    end

    private

    def render_brand
      a(href: "/admin", class: "group flex items-center gap-2.5 px-4 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring") do
        span(class: "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground") do
          render Ink::Icon.new(:pen_tool, size: :sm)
        end
        div do
          strong(class: "block text-base font-semibold leading-none tracking-[-0.03em] text-white") { @brand_title }
          span(class: "mt-1 block text-[9px] font-bold uppercase tracking-[0.22em] text-sidebar-foreground/40") { @brand_sub }
        end
      end
    end

    def render_group(group)
      div(class: "relative flex w-full min-w-0 flex-col py-1") do
        if group[:label]
          span(class: "flex h-7 shrink-0 items-center px-2.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-sidebar-foreground/60") { group[:label] }
        end
        group[:items].each { |item| render_item(item) }
      end
    end

    def render_item(item)
      if item[:children]&.any?
        render_parent_item(item)
      else
        render_leaf_item(item)
      end
    end

    def render_parent_item(item)
      active = item[:current]
      expanded = active

      div(data: { controller: "toggle" }) do
        button(
          type: "button",
          class: "group relative flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-xs transition-colors #{active ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold shadow-sm" : "text-sidebar-foreground/58 hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground"}",
          data: { action: "click->toggle#toggle" },
          aria: { expanded: expanded.to_s }
        ) do
          span(class: "flex h-4 w-4 shrink-0 items-center justify-center #{active ? "text-primary" : "text-sidebar-foreground/38 group-hover:text-sidebar-accent-foreground/75"}") do
            render Ink::Icon.new(item[:icon] || :circle, size: :sm)
          end
          span(class: "flex-1 min-w-0 truncate text-left") { item[:label] }
          render_badge(item[:badge]) if item[:badge]
          span(class: "flex h-4 w-4 shrink-0 items-center justify-center text-sidebar-foreground/38#{' is-open' if expanded}", data: { toggle_target: "icon" }) do
            render Ink::Icon.new(:chevron_right, size: :xs, class_name: "ink-nav-disclosure-icon")
          end
        end

        div(
          class: "mt-0.5 mb-1 ml-4 flex flex-col gap-0.5 border-l border-sidebar-border pl-2#{' hidden' unless expanded}",
          data: { toggle_target: "menu" }
        ) do
          item[:children].each { |child| render_leaf_item(child) }
        end
      end
    end

    def render_leaf_item(item)
      active = item[:current]
      a(
        href: item[:path],
        class: "group relative flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-xs transition-colors #{active ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold shadow-sm" : "text-sidebar-foreground/58 hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground"}",
        aria: active ? { current: "page" } : nil
      ) do
        span(class: "flex h-4 w-4 shrink-0 items-center justify-center #{active ? "text-primary" : "text-sidebar-foreground/38 group-hover:text-sidebar-accent-foreground/75"}") do
          render Ink::Icon.new(item[:icon] || :circle, size: :sm)
        end
        span(class: "flex-1 min-w-0 truncate") { item[:label] }
        render_badge(item[:badge]) if item[:badge]
      end
    end

    def render_badge(badge)
      span(class: "flex h-5 min-w-5 items-center justify-center rounded-full bg-primary/18 px-1.5 text-[10px] font-bold text-primary") { badge.to_s }
    end

    def render_footer
      div(class: "border-t border-sidebar-border px-4 py-4") { @footer.call }
    end
  end
end
