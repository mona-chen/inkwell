module Ink
  class ToolbarTitle < Component
    def initialize(title:, subtitle: nil)
      @title = title
      @subtitle = subtitle
    end

    def view_template
      div(class: "ink-page-header__title-row") { h1(class: "ink-page-title") { @title } }
      p(class: "ink-page-header__description") { @subtitle } if @subtitle.present?
    end
  end
end
