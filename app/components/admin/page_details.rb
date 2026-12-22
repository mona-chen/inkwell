# frozen_string_literal: true

module Admin
  # The edit screen for a page designed in the Builder. The page's content lives in the
  # Builder, so this screen holds only what surrounds it: title, address, status, search
  # and sharing details, and a live thumbnail with a way back into the Builder.
  class PageDetails < ApplicationComponent
    def initialize(page:)
      @page = page
    end

    def view_template
      render PageHeader.new(title: @page.title.presence || "Untitled", back: admin_pages_path, back_label: "Pages", description: nil) do |header|
        header.actions do
          render Button.new("View", href: @page.url, variant: :default, icon: :external_link, target: "_blank") if @page.status == "published"
          render Button.new("Open in Builder", href: builder_path, variant: :primary, icon: :layout_template)
        end
      end

      errors

      form_with(model: [:admin, @page], class: "ink-details", id: "page-details-form") do |f|
        div(class: "ink-details__main") do
          render Section.new(title: "General", description: "How this page is named and where it lives.", id: "page-general") do
            div(class: "ink-fields") do
              div(class: "ink-field") do
                label(class: "ink-label", for: "page_title") { "Title" }
                f.text_field :title, id: "page_title", required: true, placeholder: "Untitled"
                p(class: "ink-hint") { "Shown in the browser tab and as the default title in search results." }
              end
              div(class: "ink-field") do
                span(class: "ink-label") { "Address" }
                div(class: "ink-url") do
                  code { full_url }
                  span(data: { controller: "clipboard" }) do
                    button(type: "button", class: "ink-url__copy", data: { clipboard_value: full_url, action: "clipboard#copy" }) { "Copy" }
                  end
                end
              end
            end
          end

          if advanced?
            render Section.new(title: "Advanced", description: "Use this page as the design for a kind of content.", id: "page-advanced") do
              div(class: "ink-fields ink-fields--2") do
                div(class: "ink-field") do
                  label(class: "ink-label", for: "page_template_for") { "Template for" }
                  f.select :template_for, [["Not a template", ""], ["Single post", "single_post"], ["Post archive", "archive"], ["Blog index", "index"]], { selected: @page.template_for.to_s }, id: "page_template_for"
                  p(class: "ink-hint") { "Replaces the theme's default design for that content." }
                end
                div(class: "ink-field") do
                  label(class: "ink-label", for: "page_menu_order") { "Order in menus" }
                  f.number_field :menu_order, id: "page_menu_order"
                end
              end
            end
          end

          Array(Inkwell::Hooks.filter(:page_editor_after_content, [], page: @page)).each do |panel|
            div(class: "ink-details__plugin") { raw panel.to_s.html_safe }
          end

          if @page.original_import_available?
            render Section.new(title: "Imported original", description: (@page.live_render_mode == "original_import" ? "The captured original is what visitors see. Your Builder version is kept separately." : "Publish the captured website as it was, keeping your Builder version separate."), id: "page-original") do |section|
              a(href: @page.original_import_url, target: "_blank", rel: "noreferrer", class: "ink-link") { @page.original_import_url }
              section.footer do
                render Button.new((@page.status == "published" && @page.live_render_mode == "original_import" ? "Republish original" : "Publish original"), type: :submit, variant: :default, size: :sm, formaction: publish_original_import_admin_page_path(@page), formmethod: "post")
              end
            end
          end
        end

        aside(class: "ink-details__side") do
          div(class: "ink-panel ink-publish") do
            div(class: "ink-publish__preview") do
              iframe(src: "#{builder_path}/preview", title: "Preview of #{@page.title}", loading: "lazy", tabindex: "-1", aria: { hidden: "true" })
              a(href: builder_path, class: "ink-publish__open", aria: { label: "Open in Builder" }) { span { "Open in Builder" } }
            end
            div(class: "ink-publish__body") do
              div(class: "ink-publish__row") do
                span(class: "ink-label") { "Status" }
                render StatusBadge.new(@page.status)
              end
              if unpublished_changes?
                p(class: "ink-publish__note") do
                  render Icon.new(:circle_dot, size: :xs)
                  plain "You have changes that aren't live yet."
                end
              end
              div(class: "ink-publish__row") do
                span(class: "ink-label") { "Last edited" }
                span(class: "text-[13px] text-muted-foreground") { "#{helpers.time_ago_in_words(@page.updated_at)} ago" }
              end
              div(class: "ink-publish__actions") do
                if @page.status != "published" || unpublished_changes?
                  render Button.new(@page.status == "published" ? "Publish changes" : "Publish", type: :submit, variant: :primary, formaction: publish_admin_page_path(@page))
                end
                render Button.new("Save", type: :submit, variant: :default)
                if @page.status == "published"
                  button(type: "submit", name: "page[status]", value: "draft", class: "ink-publish__unpublish") { "Unpublish" }
                end
              end
            end
          end
        end
      end
    end

    private

    def errors
      return if @page.errors.none?
      div(role: "alert", class: "ink-alert ink-alert--danger") do
        strong { "Check these details:" }
        ul { @page.errors.full_messages.each { |message| li { message } } }
      end
    end

    def advanced?
      !Current.site.customer_tier?
    end

    def unpublished_changes?
      @page.status == "published" && @page.draft_content.present?
    end

    def builder_path = "/builder/page/#{@page.id}"

    def full_url
      "#{helpers.request.base_url}#{@page.url}"
    end
  end
end
