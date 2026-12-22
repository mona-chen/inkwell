module Ink
  # A titled block of a settings or detail screen. Sections stack with hairlines between them.
  class Section < Component
    def initialize(title:, description: nil, id: nil, danger: false)
      @title = title
      @description = description
      @id = id
      @danger = danger
      @aside = nil
      @footer = nil
    end

    def aside(&block) = (@aside = block)
    def footer(&block) = (@footer = block)

    def view_template(&block)
      section(class: "ink-section#{" ink-section--danger" if @danger}", id: @id, aria: { labelledby: (@id && "#{@id}-title") }) do
        div(class: "ink-section__head") do
          div do
            h2(class: "ink-section__title", id: (@id && "#{@id}-title")) { @title }
            p(class: "ink-section__description") { @description } if @description.present?
          end
          div(class: "flex shrink-0 items-center gap-2") { @aside.call } if @aside
        end
        block&.call(self)
        div(class: "ink-section__footer") { @footer.call } if @footer
      end
    end
  end
end
