module Funnels
  # Funnels list: each funnel's path at a glance, its status and how it converts.
  class IndexPage < ApplicationComponent
    def initialize(funnels:, templates:, creating: false)
      @funnels = funnels
      @creating = creating
      @templates = templates
    end

    def view_template
      render PageHeader.new(title: "Funnels", count: @funnels.size, description: "Guide visitors through a sequence of pages, from first visit to sign-up or sale, and see where they drop off.") do |header|
        header.actions { render DialogTrigger.new("New funnel", dialog: "new-funnel-dialog", icon: :plus) }
      end

      div(class: "mt-6") do
        if @funnels.empty?
          div(class: "fnl-empty") do
            render EmptyState.new(title: "No funnels yet", description: "Start from a lead capture, webinar or sales funnel. Each step is a page you design in the Builder.", icon: :filter) do |empty|
              empty.action(DialogTrigger.new("Create your first funnel", dialog: "new-funnel-dialog", variant: :primary, icon: :plus))
            end
          end
        else
          div(class: "ink-table-card") do
            table(class: "ink-table") do
              thead do
                tr do
                  th { "Funnel" }
                  th { "Status" }
                  th(class: "is-num") { "Visitors · 30 days" }
                  th(class: "is-num") { "Conversion" }
                  th(class: "is-actions") { span(class: "sr-only") { "Actions" } }
                end
              end
              tbody do
                @funnels.each { |funnel| funnel_row(funnel) }
              end
            end
          end
        end
      end

      new_funnel_dialog
    end

    private

    def funnel_row(funnel)
      stats = Funnels::Stats.new(funnel, period: "30d")
      tr do
        td do
          render NameCell.new(title: funnel.name, href: "/plugins/funnels/#{funnel.id}", icon: :filter, subtitle: path_summary(funnel))
        end
        td { render StatusBadge.new(funnel.live? ? "live" : "draft", label: funnel.live? ? "Live" : "Draft", tone: funnel.live? ? :success : :neutral) }
        td(class: "is-num") { helpers.number_with_delimiter(stats.entry_visitors) }
        td(class: "is-num") { percent(stats.conversion_rate) }
        td(class: "is-actions") do
          render RowMenu.new(id: "funnel-#{funnel.id}", label: "Actions for #{funnel.name}") do |menu|
            menu.link("Open", "/plugins/funnels/#{funnel.id}", icon: :arrow_right)
            if funnel.live?
              menu.action("Pause", "/plugins/funnels/#{funnel.id}", method: :patch, params: { status: "draft" }, icon: :pause)
            elsif funnel.steps.any?
              menu.action("Go live", "/plugins/funnels/#{funnel.id}", method: :patch, params: { status: "live" }, icon: :play)
            end
            menu.separator
            menu.action("Delete", "/plugins/funnels/#{funnel.id}", method: :delete, icon: :trash_2, danger: true, confirm: "Delete “#{funnel.name}”? Its pages stay in Pages; visit history is removed.")
          end
        end
      end
    end

    def path_summary(funnel)
      names = funnel.steps.map(&:name)
      return "No steps yet" if names.empty?

      names.join(" → ")
    end

    def percent(rate)
      rate.nil? ? "—" : "#{(rate * 100).round(1).to_s.sub(/\.0\z/, "")}%"
    end

    def new_funnel_dialog
      render Dialog.new(id: "new-funnel-dialog", title: "New funnel", open: @creating, description: "Pick a design. Every step gets a finished draft page to make your own, and you can add, remove or reorder steps later.") do
        form_with(url: "/plugins/funnels", method: :post, class: "ink-dialog__form") do
          div(class: "ink-fields") do
            div(class: "ink-field") do
              label(class: "ink-label", for: "funnel-name") { "Name" }
              input(type: "text", id: "funnel-name", name: "name", placeholder: "Spring webinar", required: true, autocomplete: "off")
            end
            fieldset(class: "ink-field") do
              legend(class: "ink-label") { "Start from" }
              div(class: "fnl-templates") do
                @templates.each_with_index do |(key, template), index|
                  label(class: "fnl-template") do
                    input(type: "radio", name: "template", value: key, checked: index.zero?)
                    previews = template[:steps].filter_map { |(_name, _kind, design)| PageTemplates.find(design) }
                    if previews.any?
                      span(class: "fnl-template__shots", aria: { hidden: "true" }) { previews.each { |design| img(src: design.preview, alt: "", loading: "lazy") } }
                    end
                    span(class: "fnl-template__body") do
                      strong { template[:label] }
                      span(class: "fnl-template__path") do
                        if template[:steps].empty?
                          plain "Add your own steps"
                        else
                          template[:steps].each_with_index do |(name, _kind, _design), i|
                            span(class: "fnl-template__arrow") { "→" } if i.positive?
                            span(class: "fnl-chip") { name }
                          end
                        end
                      end
                    end
                  end
                end
              end
            end
          end
          div(class: "ink-dialog__footer") do
            render Button.new("Cancel", variant: :default, data: { action: "ink-dialog#close" })
            render Button.new("Create funnel", type: :submit, variant: :primary)
          end
        end
      end
    end
  end
end
