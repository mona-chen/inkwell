# frozen_string_literal: true

module Admin
  class PostsPage < ApplicationComponent
    STATUSES = [["All", nil], ["Published", "published"], ["Drafts", "draft"], ["Scheduled", "scheduled"], ["Trash", "trashed"]].freeze

    def initialize(posts:, status: nil, q: nil, pagy: nil, category: nil)
      @posts = posts
      @status = status
      @q = q
      @pagy = pagy
      @category = category
    end

    def view_template
      div(class: "workspace-list", data: { controller: "bulk-selection" }) do
        render PageHeader.new(
          title: "Posts",
          count: counts.values.sum - counts.fetch("trashed", 0),
          description: "Write, schedule and publish articles for your blog."
        ) do |header|
          header.actions { render Button.new("New post", href: new_admin_post_path, variant: :primary, icon: :plus) }
        end

        render Tabs.new(label: "Post status", items: STATUSES.map { |(label, value)|
          { label: label, href: admin_posts_path(status: value, q: @q.presence), active: @status == value, count: tab_count(value) }
        })

        render TableToolbar.new(url: admin_posts_path, q: @q, placeholder: "Search posts", hidden: { status: @status }, filters: category_filter)

        if @posts.empty?
          render_empty
        else
          render_table
          render BulkActions.new(kind: "posts", status: @status, q: @q)
          render ContentPagination.new(collection: @posts, kind: "posts", status: @status, q: @q)
        end
      end
    end

    private

    def counts
      @counts ||= Current.site.posts.group(:status).count
    end

    def tab_count(value)
      value.nil? ? counts.values.sum - counts.fetch("trashed", 0) : counts.fetch(value, 0)
    end

    def category_filter
      categories = Current.site.terms.categories.order(:name).pluck(:name, :slug)
      return [] if categories.empty?
      [{ name: "category", label: "Category", selected: @category, options: [["All categories", ""], *categories] }]
    end

    def render_table
      div(class: "ink-table-card") do
        div(class: "ink-table-scroll") do
          table(class: "ink-table") do
            thead do
              tr do
                th(class: "is-check") do
                  input(type: "checkbox", aria: { label: "Select all posts on this page" }, data: { bulk_selection_target: "all", action: "change->bulk-selection#toggleAll" })
                end
                th { "Post" }
                th { "Status" }
                th { "Category" }
                th { "Updated" }
                th(class: "is-actions") { span(class: "sr-only") { "Actions" } }
              end
            end
            tbody do
              @posts.each { |post| render_row(post) }
            end
          end
        end
      end
    end

    def render_row(post)
      tr(data: { content_row: true }) do
        td(class: "is-check") do
          input(type: "checkbox", name: "ids[]", value: post.id, form: "bulk-content-form", aria: { label: "Select #{post.title}" }, data: { bulk_selection_target: "item", action: "change->bulk-selection#refresh" })
        end
        td do
          render NameCell.new(
            title: post.title,
            href: edit_admin_post_path(post),
            subtitle: "by #{post.author&.name || "Unknown"}",
            icon: :file_text,
            image: cover_url(post)
          )
        end
        td { render StatusBadge.new(post.status) }
        td(class: "is-muted") { post.categories.map(&:name).first(2).join(", ").presence || "—" }
        td(class: "is-muted") { time_label(post) }
        td(class: "is-actions") { render_menu(post) }
      end
    end

    def render_menu(post)
      render RowMenu.new(id: "post-#{post.id}", label: "Actions for #{post.title}") do |menu|
        menu.link("Edit", edit_admin_post_path(post), icon: :pencil)
        menu.link("View on site", post.url, icon: :external_link, target: "_blank") if post.status == "published" && post.respond_to?(:url)
        menu.link("Revisions", admin_post_revisions_path(post), icon: :history)
        menu.separator
        if post.status == "trashed"
          menu.action("Restore as draft", "/admin/posts/bulk", icon: :undo_2, params: { bulk_action: "restore", "ids[]": post.id, status: @status })
          menu.action("Delete permanently", "/admin/posts/bulk", icon: :trash_2, danger: true, confirm: "Delete “#{post.title}” permanently? This cannot be undone.", params: { bulk_action: "delete", "ids[]": post.id, status: @status })
        else
          menu.action("Move to trash", admin_post_path(post), method: :delete, icon: :trash_2, danger: true)
        end
      end
    end

    def cover_url(post)
      return unless post.respond_to?(:featured_image) && post.featured_image.respond_to?(:url)
      post.featured_image.url
    rescue StandardError
      nil
    end

    def time_label(post)
      return "Scheduled #{post.published_at.strftime("%b %-d, %H:%M")}" if post.status == "scheduled" && post.published_at
      "#{helpers.time_ago_in_words(post.updated_at)} ago"
    end

    def render_empty
      render EmptyState.new(
        title: @q.present? ? "No posts match “#{@q}”" : (empty_status_title || "No posts yet"),
        description: @q.present? ? "Try a different search or clear the filters." : "Write your first post and publish it to the world.",
        icon: :file_text
      ) do |state|
        state.action(Button.new("Write a post", href: new_admin_post_path, variant: :primary, icon: :plus)) unless @q.present? || @status == "trashed"
      end
    end

    def empty_status_title
      case @status
      when "published" then "No published posts"
      when "draft" then "No drafts"
      when "scheduled" then "Nothing scheduled"
      when "trashed" then "Trash is empty"
      end
    end
  end
end
