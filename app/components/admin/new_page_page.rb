# frozen_string_literal: true

module Admin
  # "New page": name it, pick a starting point, land in the Builder. One form, one click per
  # starter; the text editor stays available for plain written pages.
  class NewPagePage < ApplicationComponent
    GROUPS = [ [ "campaign", "Simple layouts" ], [ "site", "Your site" ] ].freeze

    def initialize(starters:, templates: [], page: nil, text_editor: true)
      @starters = starters
      @templates = templates
      @page = page
      @text_editor = text_editor
    end

    def view_template
      render PageHeader.new(title: "New page", back: admin_pages_path, back_label: "Pages", description: "Pick a starting point. It opens in the Builder as a draft, and everything on it can be changed.")

      if @page&.errors&.any?
        div(role: "alert", class: "ink-alert ink-alert--danger") { @page.errors.full_messages.to_sentence }
      end

      form_with(url: start_admin_pages_path, method: :post, class: "np", data: { turbo: false }) do
        div(class: "ink-field np-name") do
          label(class: "ink-label", for: "np-title") { "Page name" }
          input(type: "text", id: "np-title", name: "title", value: @page&.title, placeholder: "Spring launch", maxlength: 120, autocomplete: "off", autofocus: true)
          p(class: "ink-hint") { "Optional. You can rename it any time." }
        end

        # Pressing Enter in the name field uses the first submit button: a blank page.
        div(class: "np-start") do
          @starters.select { |starter| starter.group == "start" }.each { |starter| wide_choice(starter) }
          text_choice if @text_editor
        end

        template_group("main", "Ready-made designs", "np-templates")
        template_group("follow_up", "Pages that follow a sign-up or sale", "np-templates np-templates--small")

        GROUPS.each do |group, title|
          starters = @starters.select { |starter| starter.group == group }
          next if starters.empty?

          section(class: "np-group", aria: { labelledby: "np-#{group}" }) do
            h2(id: "np-#{group}") { title }
            div(class: "np-grid") { starters.each { |starter| card(starter) } }
          end
        end
      end
    end

    private

    def wide_choice(starter)
      button(type: "submit", name: "starter", value: starter.key, class: "np-wide") do
        span(class: "np-wide__icon") { render Icon.new(:plus, size: :sm) }
        span { strong { starter.label }; small { starter.description } }
      end
    end

    def text_choice
      a(href: new_admin_page_path(editor: "text"), class: "np-wide") do
        span(class: "np-wide__icon") { render Icon.new(:file_text, size: :sm) }
        span { strong { "Text page" }; small { "Just writing, like terms or a policy. Uses your theme." } }
      end
    end

    def template_group(group, title, css)
      templates = @templates.select { |template| template.group == group }
      return if templates.empty?

      section(class: "np-group", aria: { labelledby: "np-#{group}" }) do
        h2(id: "np-#{group}") { title }
        div(class: css) do
          templates.each do |template|
            button(type: "submit", name: "template", value: template.key, class: "np-card np-card--design") do
              span(class: "np-shot", aria: { hidden: "true" }) { img(src: template.preview, alt: "", loading: "lazy", decoding: "async") }
              span(class: "np-card__body") { strong { template.label }; small { template.description } }
            end
          end
        end
      end
    end

    def card(starter)
      button(type: "submit", name: "starter", value: starter.key, class: "np-card") do
        span(class: "np-thumb", aria: { hidden: "true" }) do
          span(class: "np-sheet") { Array(starter.shape).each { |shape| block(shape) } }
        end
        span(class: "np-card__body") { strong { starter.label }; small { starter.description } }
      end
    end

    def block(shape)
      count = { "cards" => 3, "price" => 3, "people" => 4, "quote" => 2, "faq" => 3 }.fetch(shape, 3)
      span(class: "np-b np-b--#{shape}") { count.times { i } }
    end
  end
end
