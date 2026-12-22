module Ink
  # Settings screens: a grouped secondary nav on the left, sections on the right
  # (Convert's Settings). Every admin setting area uses this one frame.
  class SettingsLayout < Component
    def initialize(id: nil, title: "Settings", **html)
      @id = id
      @title = title
      @html = html
      @nav_block = nil
      @content_block = nil
    end

    def navigation(label: nil, &block)
      @nav_label = label
      @nav_block = block
    end

    def content(&block) = (@content_block = block)

    def view_template(&block)
      block&.call(self)
      div(id: @id, class: "ink-settings", **@html) do
        aside do
          navigation = SettingsNavigation.new(label: @nav_label, title: @title)
          @nav_block&.call(navigation)
          render navigation
        end
        div(class: "ink-settings__body") { @content_block&.call }
      end
    end
  end

  class SettingsNavigation < Component
    def initialize(label: nil, title: nil, &block)
      @label = label
      @title = title
      @items = []
      @block = block
    end

    def group(label) = (@items << { group: label })

    def item(label, href:, icon: nil, current: false)
      @items << { label: label, href: href, icon: icon, current: current }
    end

    def view_template(&block)
      (@block || block)&.call(self)
      nav(aria: { label: @label || @title || "Settings" }, class: "ink-settings__nav") do
        h2(class: "ink-settings__nav-title") { @title } if @title
        @items.each do |item|
          if item[:group]
            div(class: "ink-settings__group") { item[:group] }
            next
          end
          a(href: item[:href], aria: { current: ("page" if item[:current]) }, class: "ink-settings__link#{" is-active" if item[:current]}") do
            render Ink::Icon.new(item[:icon], size: :sm) if item[:icon]
            span { item[:label] }
          end
        end
      end
    end
  end
end
