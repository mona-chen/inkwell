module Funnels
  # One funnel: headline numbers, then the path drawn as a column of step cards with the
  # share of visitors who went on between each pair. Each card links to its page in the
  # Builder; steps are added, renamed, reordered and removed in place.
  class ShowPage < ApplicationComponent
    PERIOD_LABELS = { "7d" => "7 days", "30d" => "30 days", "90d" => "90 days", "all" => "All time" }.freeze

    def initialize(funnel:, stats:, pages:)
      @funnel = funnel
      @stats = stats
      @pages = pages
    end

    def view_template
      render PageHeader.new(title: @funnel.name, back: "/plugins/funnels", back_label: "Funnels",
        description: "#{@funnel.steps.size} #{@funnel.steps.size == 1 ? "step" : "steps"} · #{@funnel.live? ? "Live" : "Draft"}") do |header|
        header.actions do
          if @funnel.live?
            status_button("Pause", "draft", :pause, :default)
          else
            status_button("Go live", "live", :play, :primary)
          end
          render RowMenu.new(id: "funnel-menu", label: "Funnel actions") do |menu|
            menu.link("Rename", "#rename-funnel-dialog", icon: :pencil)
            menu.separator
            menu.action("Delete funnel", "/plugins/funnels/#{@funnel.id}", method: :delete, icon: :trash_2, danger: true, confirm: "Delete “#{@funnel.name}”? Its pages stay in Pages; visit history is removed.")
          end
        end
      end

      unless @funnel.live?
        div(class: "fnl-notice") do
          render Ink::Icon.new(:info, size: :sm)
          p { "This funnel is a draft. Visits aren't counted and forms don't move people to the next step until you go live." }
        end
      end

      div(class: "ink-subnav") do
        nav(class: "ink-segmented", aria: { label: "Period" }) do
          PERIOD_LABELS.each do |key, label|
            a(href: "/plugins/funnels/#{@funnel.id}?period=#{key}", class: ("is-active" if @stats.period == key)) { label }
          end
        end
      end

      div(class: "ink-stats") do
        stat("Entered", number(@stats.entry_visitors), "Visitors who reached step 1")
        stat("Completed", number(@stats.completed), @funnel.steps.size > 1 ? "Reached the last step" : "Went on from step 1")
        stat("Conversion", percent(@stats.conversion_rate), "Completed ÷ entered")
        stat("Biggest drop", biggest_drop_label, biggest_drop_hint)
      end

      div(class: "fnl-flow") do
        if @stats.rows.empty?
          render EmptyState.new(title: "No steps yet", description: "Add the first page visitors land on.", icon: :filter) do |empty|
            empty.action(DialogTrigger.new("Add a step", dialog: "add-step-dialog", variant: :primary, icon: :plus))
          end
        else
          @stats.rows.each_with_index do |row, index|
            step_card(row, index)
            connector(row) unless index == @stats.rows.size - 1
          end
          button(type: "button", class: "fnl-add", data: { controller: "ink-dialog-trigger", ink_dialog_trigger_target_value: "add-step-dialog", action: "ink-dialog-trigger#open" }) do
            render Ink::Icon.new(:plus, size: :sm)
            span { "Add step" }
          end
        end
      end

      add_step_dialog
      rename_dialog
      @funnel.steps.each { |step| edit_step_dialog(step) }
    end

    private

    def status_button(text, status, icon, variant)
      form_with(url: "/plugins/funnels/#{@funnel.id}", method: :patch, class: "inline") do
        input(type: "hidden", name: "status", value: status)
        render Button.new(text, type: :submit, variant: variant, icon: icon)
      end
    end

    def stat(label, value, hint)
      div(class: "ink-stat") do
        div(class: "ink-stat__label") { label }
        div(class: "ink-stat__value") { value }
        div(class: "ink-stat__hint") { hint }
      end
    end

    def step_card(row, index)
      step = row.step
      page = step.page
      published = page.status == "published"
      max = [@stats.entry_visitors, 1].max
      article(class: "fnl-step", id: "step-#{step.id}") do
        div(class: "fnl-step__rail") { span(class: "fnl-step__num") { (index + 1).to_s } }
        div(class: "fnl-step__card") do
          div(class: "fnl-step__preview") do
            if page.builder_canvas?(page.editing_blocks.presence || page.content_blocks)
              iframe(src: "/builder/page/#{page.id}/preview", loading: "lazy", tabindex: "-1", aria: { hidden: true }, title: "")
            else
              div(class: "fnl-step__blank") { render Ink::Icon.new(:layout_template, size: :md) }
            end
            a(href: "/builder/page/#{page.id}", class: "fnl-step__open") { span { "Open in Builder" } }
          end
          div(class: "fnl-step__body") do
            div(class: "fnl-step__head") do
              div do
                div(class: "fnl-step__title") do
                  h3 { step.name }
                  span(class: "fnl-chip") { step.kind_label }
                end
                div(class: "fnl-step__page") do
                  a(href: "/builder/page/#{page.id}") { page.title }
                  span(class: "fnl-step__url") { page.url }
                  render StatusBadge.new(published ? "published" : "draft", label: published ? "Published" : "Draft page")
                end
              end
              render RowMenu.new(id: "step-#{step.id}-menu", label: "Actions for #{step.name}") do |menu|
                menu.link("Open in Builder", "/builder/page/#{page.id}", icon: :pen_tool)
                menu.link("View page", page.url, icon: :external_link, target: "_blank") if published
                menu.link("Edit step", "#step-#{step.id}-dialog", icon: :pencil)
                menu.action("Move up", "/plugins/funnels/#{@funnel.id}/steps/#{step.id}/move", method: :patch, params: { direction: "up" }, icon: :arrow_up) if index.positive?
                menu.action("Move down", "/plugins/funnels/#{@funnel.id}/steps/#{step.id}/move", method: :patch, params: { direction: "down" }, icon: :arrow_down) if index < @stats.rows.size - 1
                menu.separator
                menu.action("Remove from funnel", "/plugins/funnels/#{@funnel.id}/steps/#{step.id}", method: :delete, icon: :trash_2, danger: true, confirm: "Remove “#{step.name}” from this funnel? The page stays in Pages.")
              end
            end
            div(class: "fnl-step__metrics") do
              metric("Visitors", number(row.visitors))
              if index == @stats.rows.size - 1 && index.positive?
                # The final step is the goal: what matters is how many of the people who
                # entered got here, not what they did next.
                metric("Of everyone who entered", percent(@stats.entry_visitors.zero? ? nil : row.visitors.to_f / @stats.entry_visitors))
              else
                metric("Went on", number(row.continued))
                metric("Rate", percent(row.rate))
              end
            end
            div(class: "fnl-bar", aria: { hidden: true }) do
              span(style: "width: #{(row.visitors * 100.0 / max).clamp(0, 100).round(1)}%")
            end
            unless published
              p(class: "fnl-step__warn") { index.zero? ? "Publish this page so visitors can enter the funnel." : "Publish this page, or visitors finishing the previous step will have nowhere to go." }
            end
          end
        end
      end
    end

    def connector(row)
      dropped = [row.visitors - row.continued, 0].max
      div(class: "fnl-link") do
        span(class: "fnl-link__line")
        span(class: "fnl-link__label") do
          render Ink::Icon.new(:arrow_down, size: :xs)
          plain row.visitors.zero? ? "No visitors yet" : "#{percent(row.rate)} went on · #{number(dropped)} dropped off"
        end
      end
    end

    def metric(label, value)
      div(class: "fnl-metric") do
        span(class: "fnl-metric__value") { value }
        span(class: "fnl-metric__label") { label }
      end
    end

    def biggest_drop
      rows = @stats.rows[0...-1].to_a.select { |row| row.visitors > row.continued }
      rows.max_by { |row| row.visitors - row.continued }
    end

    def biggest_drop_label
      row = biggest_drop
      row ? row.step.name : (@stats.entry_visitors.positive? ? "None" : "—")
    end

    def biggest_drop_hint
      row = biggest_drop
      return "#{number(row.visitors - row.continued)} left at this step" if row

      @stats.entry_visitors.positive? ? "Nobody has dropped off" : "Not enough visits yet"
    end

    def number(value) = helpers.number_with_delimiter(value.to_i)

    def percent(rate)
      rate.nil? ? "—" : "#{(rate * 100).round(1).to_s.sub(/\.0\z/, "")}%"
    end

    def kind_options(selected)
      Funnels::Step::KINDS.each do |key, label|
        option(value: key, selected: key == selected) { label }
      end
    end

    def add_step_dialog
      render Dialog.new(id: "add-step-dialog", title: "Add a step", description: "Each step is a page. Start a new one, or use a page you already made.") do
        form_with(url: "/plugins/funnels/#{@funnel.id}/steps", method: :post, class: "ink-dialog__form") do
          div(class: "ink-fields") do
            div(class: "ink-field") do
              label(class: "ink-label", for: "step-name") { "Step name" }
              input(type: "text", id: "step-name", name: "name", placeholder: "Thank you", required: true, autocomplete: "off")
            end
            div(class: "ink-field") do
              label(class: "ink-label", for: "step-kind") { "Type" }
              select(id: "step-kind", name: "kind") { kind_options(@funnel.steps.empty? ? "landing" : "thank_you") }
            end
            div(class: "ink-field") do
              label(class: "ink-label", for: "step-page") { "Page" }
              select(id: "step-page", name: "page_id") do
                option(value: "new") { "Create a new page" }
                if @pages.any?
                  optgroup(label: "Existing pages") do
                    @pages.each { |page| option(value: page.id) { "#{page.title}#{" (draft)" unless page.status == "published"}" } }
                  end
                end
              end
              p(class: "ink-hint") { "A page can belong to one funnel. New pages start as drafts you design in the Builder." }
            end
          end
          div(class: "ink-dialog__footer") do
            render Button.new("Cancel", variant: :default, data: { action: "ink-dialog#close" })
            render Button.new("Add step", type: :submit, variant: :primary)
          end
        end
      end
    end

    def rename_dialog
      render Dialog.new(id: "rename-funnel-dialog", title: "Rename funnel") do
        form_with(url: "/plugins/funnels/#{@funnel.id}", method: :patch, class: "ink-dialog__form") do
          div(class: "ink-fields") do
            div(class: "ink-field") do
              label(class: "ink-label", for: "funnel-rename") { "Name" }
              input(type: "text", id: "funnel-rename", name: "name", value: @funnel.name, required: true, autocomplete: "off")
            end
          end
          div(class: "ink-dialog__footer") do
            render Button.new("Cancel", variant: :default, data: { action: "ink-dialog#close" })
            render Button.new("Save", type: :submit, variant: :primary)
          end
        end
      end
    end

    def edit_step_dialog(step)
      render Dialog.new(id: "step-#{step.id}-dialog", title: "Edit step") do
        form_with(url: "/plugins/funnels/#{@funnel.id}/steps/#{step.id}", method: :patch, class: "ink-dialog__form") do
          div(class: "ink-fields") do
            div(class: "ink-field") do
              label(class: "ink-label", for: "step-#{step.id}-name") { "Step name" }
              input(type: "text", id: "step-#{step.id}-name", name: "name", value: step.name, required: true, autocomplete: "off")
            end
            div(class: "ink-field") do
              label(class: "ink-label", for: "step-#{step.id}-kind") { "Type" }
              select(id: "step-#{step.id}-kind", name: "kind") { kind_options(step.kind) }
            end
          end
          div(class: "ink-dialog__footer") do
            render Button.new("Cancel", variant: :default, data: { action: "ink-dialog#close" })
            render Button.new("Save", type: :submit, variant: :primary)
          end
        end
      end
    end
  end
end
