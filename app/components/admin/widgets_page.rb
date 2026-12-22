# frozen_string_literal: true

module Admin
  # Widget area management (WordPress Appearance → Widgets equivalent). Tabs switch between
  # the theme's areas; each shows its widgets with inline edit + delete and an add form.
  class WidgetsPage < ApplicationComponent
    AREA_LABELS = {
      "sidebar" => "Sidebar",
      "footer-1" => "Footer column 1",
      "footer-2" => "Footer column 2",
      "footer-3" => "Footer column 3"
    }.freeze

    def initialize(area:, widgets:)
      @area = area
      @widgets = widgets
    end

    def view_template
      render Toolbar.new do |toolbar|
        toolbar.leading do
          render ToolbarTitle.new(title: "Site design", subtitle: "Templates, shared parts, and your frontend theme.")
        end
        toolbar.trailing { render DialogTrigger.new("Add widget", dialog: "new-widget-dialog") }
      end

      render DesignNavigation.new(current: "widgets")

      div(class: "ink-subnav") do
        nav(class: "ink-segmented", aria: { label: "Widget area" }) do
          Widget::AREAS.each do |area|
            a(href: admin_widgets_path(area: area), class: ("is-active" if area == @area), aria: { current: ("page" if area == @area) }) { AREA_LABELS[area] }
          end
        end
        p(class: "ink-hint") { "Widgets appear in your theme's #{AREA_LABELS[@area].downcase}." }
      end

      if @widgets.empty?
        render EmptyState.new(title: "No widgets in the #{AREA_LABELS[@area].downcase}", description: "Add text, recent posts or social links to this area.", icon: :layout_panel_left) do |state|
          state.action(DialogTrigger.new("Add widget", dialog: "new-widget-dialog"))
        end
      else
        div(class: "ink-table-card") do
          @widgets.each { |widget| render_widget_row(widget) }
        end
      end

      render Dialog.new(id: "new-widget-dialog", title: "Add widget", description: "Only the fields the chosen type uses appear on your site.") do
        form_with(url: admin_widgets_path, method: :post, class: "ink-dialog__form") do |f|
          div(class: "ink-fields") do
                div do
                  f.label :kind, "Type", class: "ink-label"
                  f.select :kind, Widget::KINDS.map(&:titleize).zip(Widget::KINDS), {}
                end
                div do
                  f.label :title, "Title", class: "ink-label"
                  f.text_field :title
                end
                div do
                  f.label :area, "Area", class: "ink-label"
                  f.select :area, AREA_LABELS.map { |k, v| [ v, k ] }, { selected: @area }
                end
                div do
                  f.label :config_body, "Text content", class: "ink-label"
                  f.text_area :config_body, name: "widget[config][body]", rows: 4
                end
                div(class: "grid grid-cols-2 gap-3") do
                  div do
                    f.label :config_count, "Recent post count", class: "ink-label"
                    f.number_field :config_count, name: "widget[config][count]", value: 5, min: 1, max: 20
                  end
                  div do
                    f.label :position, "Order", class: "ink-label"
                    f.number_field :position, value: @widgets.size + 1, min: 0
                  end
                end
                div do
                  f.label :config_url, "Social URL", class: "ink-label"
                  f.text_field :config_url, name: "widget[config][url]", placeholder: "https://…"
                end
                div do
                  f.label :config_label, "Social link label", class: "ink-label"
                  f.text_field :config_label, name: "widget[config][label]", placeholder: "Follow us"
                end
                p(class: "ink-hint") { "Only fields used by the selected widget type appear on the site." }
          end
          div(class: "ink-dialog__footer") do
            render Button.new("Cancel", variant: :default, data: { action: "ink-dialog#close" })
            render Button.new("Add widget", type: :submit, variant: :primary)
          end
        end
      end
    end

    private

    def input_class
      "min-h-9 w-full rounded-lg border border-border bg-background px-3 py-2 text-[13px] text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/20"
    end

    def render_widget_row(widget)
      div(class: "ink-list-row ink-widget-row") do
        form_with(url: admin_widget_path(widget), method: :patch, class: "ink-list-row__body grid gap-2") do |f|
          div(class: "flex items-center gap-3") do
            render NameCell.new(title: widget.title.presence || widget.kind.titleize, subtitle: widget.kind.titleize, icon: { "text" => :type, "recent_posts" => :list, "social" => :share_2 }.fetch(widget.kind, :square))
            div(class: "ml-auto flex items-center gap-1.5") do
              render Button.new("Save", type: :submit, variant: :default, size: :sm)
              render ButtonTo.new("Remove", href: admin_widget_path(widget), method: :delete, variant: :ghost, size: :sm,
                data: { turbo_confirm: "Remove this widget?" })
            end
          end
          if widget.kind == "text"
            f.text_area :config_body, name: "widget[config][body]", rows: 2, value: widget.config["body"]
          elsif widget.kind == "recent_posts"
            div(class: "grid grid-cols-2 gap-3") do
              f.number_field :config_count, name: "widget[config][count]", value: widget.config["count"] || 5, min: 1, max: 20
              f.number_field :position, value: widget.position, min: 0
            end
          elsif widget.kind == "social"
            div(class: "grid gap-3 sm:grid-cols-2") do
              f.text_field :config_url, name: "widget[config][url]", value: widget.config["url"], placeholder: "https://…"
              f.text_field :config_label, name: "widget[config][label]", value: widget.config["label"], placeholder: "Follow us"
            end
          end
        end
      end
    end
  end
end
