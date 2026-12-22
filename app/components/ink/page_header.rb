module Ink
  # The one page header every admin screen uses: optional back link and eyebrow, title with
  # an optional count, a description, and actions on the right (Convert's page header).
  class PageHeader < Component
    def initialize(title:, count: nil, description: nil, eyebrow: nil, back: nil, back_label: "Back", id: nil)
      @title = title
      @count = count
      @description = description
      @eyebrow = eyebrow
      @back = back
      @back_label = back_label
      @id = id
      @actions = nil
    end

    def actions(&block) = (@actions = block)

    def view_template(&block)
      block&.call(self)
      header(class: "ink-page-header", id: @id, data: { ink: "page-header" }) do
        div(class: "ink-page-header__copy") do
          if @back
            a(href: @back, class: "ink-page-header__back") do
              render Ink::Icon.new(:arrow_left, size: :xs)
              plain @back_label
            end
          end
          div(class: "ink-page-header__eyebrow") { @eyebrow } if @eyebrow
          div(class: "ink-page-header__title-row") do
            h1(class: "ink-page-title") { @title }
            span(class: "ink-count") { @count.to_s } unless @count.nil?
          end
          p(class: "ink-page-header__description") { @description } if @description.present?
        end
        div(class: "ink-page-header__actions") { @actions.call } if @actions
      end
    end
  end
end
