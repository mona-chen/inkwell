module Ink
  # The "⋯" menu at the end of a row. Every per-row action lives here instead of inline
  # buttons. Uses the native popover API; ink-menu positions the panel next to its trigger.
  class RowMenu < Component
    def initialize(id:, label: "Actions")
      @id = "menu-#{id}"
      @label = label
      @items = []
    end

    def link(text, href, icon: nil, danger: false, target: nil)
      @items << [:link, text, href, icon, danger, target]
    end

    def action(text, url, method: :post, icon: nil, danger: false, confirm: nil, params: {})
      @items << [:action, text, url, icon, danger, method, confirm, params]
    end

    def separator = (@items << [:separator])

    def view_template(&block)
      block&.call(self)
      return if @items.empty?

      div(class: "ink-row-menu", data: { controller: "ink-menu" }) do
        button(type: "button", class: "ink-row-menu__trigger", popovertarget: @id, aria: { label: @label, haspopup: "menu", expanded: "false" }, data: { ink_menu_target: "trigger" }) do
          render Ink::Icon.new(:ellipsis, size: :sm)
        end
        div(id: @id, popover: "auto", class: "ink-row-menu__panel", role: "menu", data: { ink_menu_target: "panel", action: "toggle->ink-menu#toggled" }) do
          @items.each { |item| render_item(item) }
        end
      end
    end

    private

    def render_item(item)
      case item.first
      when :separator
        div(class: "ink-row-menu__sep", role: "separator")
      when :link
        _, text, href, icon, danger, target = item
        a(href: href, role: "menuitem", class: ("is-danger" if danger), target: target) do
          render Ink::Icon.new(icon, size: :sm) if icon
          plain text
        end
      when :action
        _, text, url, icon, danger, method, confirm, params = item
        form(action: url, method: "post", data: (confirm ? { turbo_confirm: confirm } : {})) do
          input(type: "hidden", name: "authenticity_token", value: helpers.form_authenticity_token)
          input(type: "hidden", name: "_method", value: method.to_s) unless method.to_s == "post"
          params.each { |name, value| input(type: "hidden", name: name, value: value) }
          button(type: "submit", role: "menuitem", class: ("is-danger" if danger)) do
            render Ink::Icon.new(icon, size: :sm) if icon
            plain text
          end
        end
      end
    end
  end
end
