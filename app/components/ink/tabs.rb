module Ink
  # Underline tabs: the single tab style across the admin. Items are links, so each tab is a
  # real URL that survives refresh and back.
  class Tabs < Component
    def initialize(label:, items:, **html)
      @label = label
      @items = items
      @html = html
    end

    def view_template
      nav(class: ["ink-tabs", @html.delete(:class)].compact.join(" "), aria: { label: @label }, **@html) do
        @items.each do |item|
          a(href: item[:href], class: "ink-tab#{" is-active" if item[:active]}", aria: { current: ("page" if item[:active]) }) do
            render Ink::Icon.new(item[:icon], size: :xs) if item[:icon]
            span { item[:label] }
            span(class: "ink-tab__count") { item[:count].to_s } unless item[:count].nil?
          end
        end
      end
    end
  end
end
