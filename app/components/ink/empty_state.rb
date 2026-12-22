module Ink
  class EmptyState < Component
    def initialize(title:, description: nil, icon: :inbox, level: 3, variant: nil, &block)
      @title = title
      @description = description
      @icon = icon
      @level = level
      @variant = variant
      @actions = []
      @block = block
    end

    def action(component) = (@actions << component)

    def view_template(&block)
      (@block || block)&.call(self)
      div(class: "ink-empty#{" border-0" if @variant == :borderless}", data: { ink: "empty-state" }) do
        div(class: "ink-empty__icon") { render Ink::Icon.new(@icon, size: :sm) }
        send(:"h#{@level}", class: "ink-empty__title") { @title }
        p(class: "ink-empty__description") { @description } if @description
        div(class: "ink-empty__actions") { @actions.each { |a| render a } } if @actions.any?
      end
    end
  end
end
