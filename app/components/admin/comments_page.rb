# frozen_string_literal: true

module Admin
  # Comments moderation: a review queue — each comment as a card with the body front and
  # center, author/post context, and approve/spam/delete actions.
  class CommentsPage < ApplicationComponent
    STATUSES = %w[pending approved spam trashed].freeze

    def initialize(comments:, status:)
      @comments = comments
      @status = status
    end

    def view_template
      render PageHeader.new(title: "Comments", description: "Review what readers say before it appears under your posts.")

      render Tabs.new(label: "Comment status", items: STATUSES.map { |status|
        { label: LABELS.fetch(status), href: admin_comments_path(status: status), active: @status == status, count: counts.fetch(status, 0) }
      })

      if @comments.empty?
        div(class: "mt-6") { render_empty }
      else
        div(class: "ink-table-card mt-6") do
          @comments.each { |comment| render_comment(comment) }
        end
        render_kaminari_pagination
      end
    end

    private

    LABELS = { "pending" => "Needs review", "approved" => "Approved", "spam" => "Spam", "trashed" => "Trash" }.freeze

    def counts
      @counts ||= Comment.joins(:post).where(posts: { site_id: Current.site.id }).group(:status).count
    end

    def render_kaminari_pagination
      return unless @comments.respond_to?(:total_pages) && @comments.total_pages > 1
      div(class: "ink-table-footer") do
        span { "Page #{@comments.current_page} of #{@comments.total_pages}" }
        div(class: "flex gap-2") do
          render Button.new("Newer", href: url_for(page: @comments.prev_page, status: @status), variant: :default, size: :sm) if @comments.prev_page
          render Button.new("Older", href: url_for(page: @comments.next_page, status: @status), variant: :default, size: :sm) if @comments.next_page
        end
      end
    end

    def render_comment(comment)
      article(class: "ink-comment") do
        span(class: "ink-name__icon", aria: { hidden: "true" }) { span(class: "text-[11px] font-semibold") { comment.author_name.to_s.split.map { |w| w[0] }.first(2).join.upcase } }
        div(class: "ink-comment__body") do
          div(class: "ink-comment__meta") do
            strong { comment.author_name }
            span { "#{helpers.time_ago_in_words(comment.created_at)} ago" }
            if comment.post
              span { "on" }
              a(href: post_path(comment.post), target: "_blank") { comment.post.title }
            end
          end
          p(class: "ink-comment__text") { comment.body }
        end
        div(class: "ink-comment__actions") do
          if comment.status == "trashed"
            render ButtonTo.new("Restore", href: admin_comment_path(comment, status: "pending"), method: :patch, variant: :default, size: :sm)
          elsif comment.status != "approved"
            render ButtonTo.new("Approve", href: admin_comment_path(comment, status: "approved"), method: :patch, variant: :primary, size: :sm, icon: :check)
          else
            render StatusBadge.new("approved")
          end
          render RowMenu.new(id: "comment-#{comment.id}", label: "Actions for comment by #{comment.author_name}") do |menu|
            menu.action("Unapprove", admin_comment_path(comment, status: "pending"), method: :patch, icon: :undo_2) if comment.status == "approved"
            menu.action("Mark as spam", admin_comment_path(comment, status: "spam"), method: :patch, icon: :ban) unless comment.status == "spam"
            menu.action("Not spam", admin_comment_path(comment, status: "pending"), method: :patch, icon: :undo_2) if comment.status == "spam"
            menu.separator
            menu.action(comment.status == "trashed" ? "Delete permanently" : "Move to trash", admin_comment_path(comment), method: :delete, icon: :trash_2, danger: true, confirm: (comment.status == "trashed" ? "Delete this comment permanently?" : nil))
          end
        end
      end
    end

    def render_empty
      render EmptyState.new(
        title: (@status == "pending" ? "All caught up" : "No #{LABELS.fetch(@status, @status).downcase} comments"),
        description: (@status == "pending" ? "New comments that need a look will appear here." : "Nothing here right now."),
        icon: :message_square
      )
    end

    def relative_time(t)
      distance = Time.current - t
      case distance
      when 0...60 then "just now"
      when 60...3600 then "#{(distance / 60).to_i}m ago"
      when 3600...86_400 then "#{(distance / 3600).to_i}h ago"
      else t.strftime("%b %-d, %Y at %l:%M%P")
      end
    end

    def status_color(status)
      case status
      when "approved" then :success
      when "spam" then :destructive
      when "trashed" then :neutral
      else :warning
      end
    end
  end
end
