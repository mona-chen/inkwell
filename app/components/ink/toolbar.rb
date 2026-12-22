module Ink
  # Older screens build their header from Toolbar + ToolbarTitle. Both now draw the same
  # header as Ink::PageHeader, so every screen shares one title, description and actions row.
  class Toolbar < Component
    def initialize(&block)
      @leading = nil
      @trailing = nil
      @block = block
    end

    def leading(&block) = (@leading = block)
    def trailing(&block) = (@trailing = block)

    def view_template(&block)
      (@block || block)&.call(self)
      header(class: "ink-page-header", data: { ink: "toolbar" }) do
        div(class: "ink-page-header__copy") { @leading&.call }
        div(class: "ink-page-header__actions") { @trailing&.call } if @trailing
      end
    end
  end
end
