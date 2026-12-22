# frozen_string_literal: true

module Admin
  # Pages index: a content-first list matching the posts index — search, status tabs,
  # and rich rows. Rendered from Admin::PagesController#index.
  class PagesPage < ApplicationComponent
    STATUSES = [["All", nil], ["Published", "published"], ["Draft", "draft"], ["Trash", "trashed"]].freeze

    def initialize(pages:, theme_routes: [], status: nil, q: nil, pagy: nil)
      @pages = pages
      @theme_routes = theme_routes
      @status = status
      @q = q
      @pagy = pagy
    end

    def view_template
      div(class: "admin-pages workspace-list", data: { controller: "bulk-selection" }) do
        render PageHeader.new(
          title: "Pages",
          count: tab_count(nil),
          description: platform? ? "Landing pages and funnels for your campaigns. Every form and visit flows into Convert." : "Standalone pages for your site: home, about, contact, landing pages."
        ) do |header|
          header.actions do
            render Button.new("View site", href: "/", variant: :default, icon: :external_link, target: "_blank")
            render Button.new("New page", href: new_admin_page_path, variant: :primary, icon: :plus)
          end
        end

        render Tabs.new(label: "Page status", items: STATUSES.map { |(label, value)|
          { label: label, href: admin_pages_path(status: value, q: @q.presence), active: @status == value, count: tab_count(value) }
        })

        render TableToolbar.new(url: admin_pages_path, q: @q, placeholder: "Search pages", hidden: { status: @status })

        if @pages.empty? && @theme_routes.empty?
          render_empty
        else
          render_page_list if @pages.any?
          render_theme_route_list if @theme_routes.any?
        end
      end
    end

    private

    def platform?
      Current.site.respond_to?(:convert_site_link) && Current.site.convert_site_link.present?
    end

    def counts
      @counts ||= Current.site.pages.where(template_for: nil).group(:status).count
    end

    def tab_count(value)
      value.nil? ? counts.values.sum - counts.fetch("trashed", 0) : counts.fetch(value, 0)
    end

    def homepage_id
      @homepage_id ||= (Current.site.setting("page_on_front").presence if Current.site.setting("show_on_front") == "page").to_s
    end

    def render_page_list
      div(class: "ink-table-card") do
        div(class: "ink-table-scroll") do
          table(class: "ink-table") do
            thead do
              tr do
                th(class: "is-check") do
                  input(type: "checkbox", aria: { label: "Select all pages on this page" }, data: { bulk_selection_target: "all", action: "change->bulk-selection#toggleAll" })
                end
                th { "Page" }
                th { "Status" }
                th { "Made with" }
                th { "Updated" }
                th(class: "is-actions") { span(class: "sr-only") { "Actions" } }
              end
            end
            tbody { @pages.each { |page| render_page_row(page) } }
          end
        end
      end
      render BulkActions.new(kind: "pages", status: @status, q: @q)
      render ContentPagination.new(collection: @pages, kind: "pages", status: @status, q: @q)
    end

    def render_page_row(page)
      builder = opens_in_builder?(page)
      tr(data: { content_row: true }) do
        td(class: "is-check") do
          input(type: "checkbox", name: "ids[]", value: page.id, form: "bulk-content-form", aria: { label: "Select #{page.title}" }, data: { bulk_selection_target: "item", action: "change->bulk-selection#refresh" })
        end
        td do
          render NameCell.new(
            title: page.title,
            href: builder ? builder_path(page) : edit_admin_page_path(page),
            subtitle: (homepage_id == page.id.to_s ? "Homepage · /" : page.url),
            icon: (homepage_id == page.id.to_s ? :house : (builder ? :layout_template : :file_text))
          )
        end
        td do
          render StatusBadge.new(page.status)
        end
        td(class: "is-muted") do
          if page.live_render_mode == "original_import"
            plain "Imported original"
          else
            plain(builder ? "Builder" : "Editor")
          end
        end
        td(class: "is-muted") { "#{helpers.time_ago_in_words(page.updated_at)} ago" }
        td(class: "is-actions") do
          div(class: "np-row-actions") do
            render Button.new("Edit", href: (builder ? builder_path(page) : edit_admin_page_path(page)), variant: :ghost, size: :sm, aria: { label: "Edit #{page.title}" }) unless page.status == "trashed"
            render RowMenu.new(id: "page-#{page.id}", label: "Actions for #{page.title}") do |menu|
              menu.link(builder ? "Edit in Builder" : "Edit", builder ? builder_path(page) : edit_admin_page_path(page), icon: :pencil)
              menu.link("Page settings", edit_admin_page_path(page), icon: :settings_2) if builder
              menu.link("View on site", page.url, icon: :external_link, target: "_blank") if page.status == "published"
              menu.separator
              if page.status == "trashed"
                menu.action("Restore as draft", "/admin/pages/bulk", icon: :undo_2, params: { bulk_action: "restore", "ids[]": page.id, status: @status })
                menu.action("Delete permanently", "/admin/pages/bulk", icon: :trash_2, danger: true, confirm: "Delete “#{page.title}” permanently? This cannot be undone.", params: { bulk_action: "delete", "ids[]": page.id, status: @status })
              else
                menu.action("Move to trash", admin_page_path(page), method: :delete, icon: :trash_2, danger: true, confirm: "Move “#{page.title}” to trash?")
              end
            end
          end
        end
      end
    end

    def opens_in_builder?(page)
      PageStarters.builder_page?(page)
    end

    def builder_path(page) = PageStarters.builder_path(page)

    def render_theme_route_list
      div(class: "mt-6") do
        render Panel.new(title: "Theme pages", description: "Pages your theme provides. You can edit their SEO details.", flush: true) do
          @theme_routes.each do |route|
            div(class: "ink-list-row", data: { theme_route_row: true }) do
              div(class: "ink-list-row__body") do
                render NameCell.new(title: route.display_title, href: edit_admin_theme_route_path(route), subtitle: route.path, icon: :panels_top_left)
              end
              div(class: "ink-list-row__end") do
                render StatusBadge.new(route.published? ? "published" : route.status)
                render RowMenu.new(id: "route-#{route.id}", label: "Actions for #{route.display_title}") do |menu|
                  menu.link("Edit SEO", edit_admin_theme_route_path(route), icon: :pencil)
                  menu.link("Preview", preview_admin_theme_route_path(route), icon: :external_link, target: "_blank")
                end
              end
            end
          end
        end
      end
    end

    def render_empty
      render EmptyState.new(
        title: @q.present? ? "No results for “#{@q}”" : (empty_status_title || "No pages yet"),
        description: @q.present? ? "Try a different search or clear the filters." : "Start from a ready-made page and make it yours in the Builder.",
        icon: :file_text
      ) do |state|
        state.action(Button.new("Create a page", href: new_admin_page_path, variant: :primary, icon: :plus)) unless @q.present? || @status == "trashed"
      end
    end

    def empty_status_title
      case @status
      when "published" then "No published pages"
      when "draft" then "No drafts"
      when "trashed" then "Trash is empty"
      end
    end

    def relative_time(t)
      distance = Time.current - t
      case distance
      when 0...60 then "just now"
      when 60...3600 then "#{(distance / 60).to_i}m ago"
      when 3600...86_400 then "#{(distance / 3600).to_i}h ago"
      when 86_400...(7 * 86_400) then "#{(distance / 86_400).to_i}d ago"
      else t.strftime("%b %-d, %Y")
      end
    end
  end
end
