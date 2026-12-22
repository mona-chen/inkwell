# frozen_string_literal: true

module Admin
  # Media library: upload dropzone, search + type filter, and a rich grid of items.
  # Clicking an item opens its details (alt/caption edit, delete) in a dialog.
  class MediaPage < ApplicationComponent
    TYPES = [["All", nil], ["Images", "image"], ["Documents", "document"]].freeze

    def initialize(media_items:, type: nil, q: nil)
      @media_items = media_items
      @type = type
      @q = q
    end

    def view_template
      div(class: "workspace-list") do
        render PageHeader.new(title: "Media", count: @media_items.total_count, description: "Images and files you can place on any page or post.") do |header|
          header.actions { render_upload_button }
        end

        render Tabs.new(label: "File type", items: TYPES.map { |(label, value)|
          { label: label, href: admin_media_path(type: value, q: @q.presence), active: @type == value }
        })

        render TableToolbar.new(url: admin_media_path, q: @q, placeholder: "Search media", hidden: { type: @type })

        div(class: "ink-media-grid", id: "media_grid") do
          if @media_items.empty?
            div(id: "media_empty_state", class: "col-span-full") do
              render EmptyState.new(
                title: @q.present? ? "No files match “#{@q}”" : "No media yet",
                description: @q.present? ? "Try a different search or clear the filters." : "Upload images and documents to use across your site.",
                icon: :image
              )
            end
          else
            @media_items.each { |item| render MediaItem.new(item: item) }
          end
        end
        render Pagination.new(pagy: @pagy) if @pagy
      end
    end

    private

    def render_upload_button
      form_with(url: admin_media_path, method: :post, multipart: true, data: { controller: "auto-submit" }, class: "contents") do |f|
        label(for: "file", class: "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[13px] font-semibold text-primary-foreground hover:bg-primary/90", data: { ink_button: true, variant: "primary", size: "md" }) do
          render Icon.new(:upload, size: :sm)
          plain "Upload"
          f.file_field :file, class: "sr-only", accept: ::MediaItem.accepted_content_types.join(","), data: { action: "change->auto-submit#submit" }
        end
      end
    end
  end
end
