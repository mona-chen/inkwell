module Ink
  # The first cell of a data row: icon or thumbnail tile, title, and a quiet second line.
  class NameCell < Component
    def initialize(title:, href: nil, subtitle: nil, icon: :file, image: nil, initials: nil)
      @title = title
      @href = href
      @subtitle = subtitle
      @icon = icon
      @image = image
      @initials = initials
    end

    def view_template
      tag = @href ? :a : :span
      send(tag, class: "ink-name", **(@href ? { href: @href } : {})) do
        span(class: "ink-name__icon", aria: { hidden: "true" }) do
          if @image.present?
            img(src: @image, alt: "", loading: "lazy")
          elsif @initials.present?
            span(class: "text-[11px] font-semibold") { @initials }
          else
            render Ink::Icon.new(@icon, size: :sm)
          end
        end
        span(class: "ink-name__text") do
          strong { @title.presence || "Untitled" }
          small { @subtitle } if @subtitle.present?
        end
      end
    end
  end
end
