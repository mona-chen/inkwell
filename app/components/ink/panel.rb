module Ink
  # A titled card inside a screen (dashboard blocks, side panels, grouped lists).
  class Panel < Component
    def initialize(title: nil, description: nil, flush: false, **html)
      @title = title
      @description = description
      @flush = flush
      @html = html
      @actions = nil
    end

    def actions(&block) = (@actions = block)

    def view_template(&block)
      captured = nil
      section(class: ["ink-panel", @html.delete(:class)].compact.join(" "), **@html) do
        if @title
          div(class: "ink-panel__head") do
            div do
              h2(class: "ink-panel__title") { @title }
              p(class: "ink-panel__description") { @description } if @description.present?
            end
            div(class: "flex items-center gap-2") { @actions.call } if @actions
          end
        end
        if @flush
          block&.call(self)
        else
          div(class: "ink-panel__body") { block&.call(self) }
        end
      end
    end
  end
end
