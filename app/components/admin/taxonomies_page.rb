# frozen_string_literal: true

module Admin
  # Categories and tags. A table of terms with how often each is used; adding and renaming
  # happen in dialogs.
  class TaxonomiesPage < ApplicationComponent
    def initialize(terms:, taxonomy:)
      @terms = terms
      @taxonomy = taxonomy
    end

    def view_template
      render PageHeader.new(title: "Categories & tags", description: "Group posts so readers can browse by topic.") do |header|
        header.actions { render DialogTrigger.new("New #{noun}", dialog: "new-term-dialog") }
      end

      render Tabs.new(label: "Taxonomy", items: [
        { label: "Categories", href: admin_taxonomies_path(taxonomy: "category"), active: @taxonomy == "category", count: Current.site.terms.categories.count },
        { label: "Tags", href: admin_taxonomies_path(taxonomy: "tag"), active: @taxonomy == "tag", count: Current.site.terms.tags.count }
      ])

      div(class: "mt-6") do
        if @terms.empty?
          render EmptyState.new(title: "No #{noun.pluralize} yet", description: "Create one here, or add it while writing a post.", icon: :tag)
        else
          div(class: "ink-table-card") do
            table(class: "ink-table") do
              thead do
                tr do
                  th { "Name" }
                  th { "Slug" }
                  th(class: "is-num") { "Posts" }
                  th(class: "is-actions") { span(class: "sr-only") { "Actions" } }
                end
              end
              tbody do
                @terms.each do |term|
                  tr do
                    td { render NameCell.new(title: term.name, icon: (@taxonomy == "tag" ? :hash : :folder)) }
                    td(class: "is-muted") { code(class: "text-[12px]") { term.slug } }
                    td(class: "is-num is-muted") { usage.fetch(term.id, 0).to_s }
                    td(class: "is-actions") do
                      render RowMenu.new(id: "term-#{term.id}", label: "Actions for #{term.name}") do |menu|
                        menu.link("Rename", "#term-#{term.id}-dialog", icon: :pencil)
                        menu.separator
                        menu.action("Delete", admin_taxonomy_path(term, taxonomy: @taxonomy), method: :delete, icon: :trash_2, danger: true, confirm: "Delete “#{term.name}”? Posts keep their content.")
                      end
                    end
                  end
                end
              end
            end
          end
        end
      end

      term_dialog(id: "new-term-dialog", title: "New #{noun}", url: admin_taxonomies_path(taxonomy: @taxonomy), method: :post, submit: "Create #{noun}")
      @terms.each do |term|
        term_dialog(id: "term-#{term.id}-dialog", title: "Rename #{noun}", url: admin_taxonomy_path(term, taxonomy: @taxonomy), method: :patch, submit: "Save", term: term)
      end
    end

    private

    def noun = (@taxonomy == "tag" ? "tag" : "category")

    def usage
      @usage ||= PostTerm.where(term_id: @terms.map(&:id)).group(:term_id).count
    end

    def term_dialog(id:, title:, url:, method:, submit:, term: nil)
      render Dialog.new(id: id, title: title) do
        form_with(url: url, method: method, class: "ink-dialog__form") do |f|
          div(class: "ink-fields") do
            div(class: "ink-field") do
              label(class: "ink-label", for: "#{id}-name") { "Name" }
              input(type: "text", id: "#{id}-name", name: "name", value: term&.name, required: true, autocomplete: "off")
            end
            div(class: "ink-field") do
              label(class: "ink-label", for: "#{id}-slug") { "Slug" }
              input(type: "text", id: "#{id}-slug", name: "slug", value: term&.slug, placeholder: "Made from the name if left empty", autocomplete: "off")
              p(class: "ink-hint") { "Used in the address, like /#{@taxonomy == "tag" ? "tags" : "categories"}/your-slug." }
            end
          end
          div(class: "ink-dialog__footer") do
            render Button.new("Cancel", variant: :default, data: { action: "ink-dialog#close" })
            render Button.new(submit, type: :submit, variant: :primary)
          end
        end
      end
    end
  end
end
