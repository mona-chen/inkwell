module Ink
  # Search on the left, filters on the right, one GET form. Filters submit on change, the
  # search on Enter. `hidden` keeps the current tab and other state in the query.
  class TableToolbar < Component
    def initialize(url:, q: nil, placeholder: "Search", hidden: {}, filters: [])
      @url = url
      @q = q
      @placeholder = placeholder
      @hidden = hidden.compact
      @filters = filters
      @end = nil
    end

    def trailing(&block) = (@end = block)

    def view_template(&block)
      block&.call(self)
      form(action: @url, method: "get", class: "ink-table-toolbar", role: "search", data: { controller: "auto-submit" }) do
        @hidden.each { |name, value| input(type: "hidden", name: name, value: value) }
        label(class: "ink-search") do
          span(class: "sr-only") { @placeholder }
          render Ink::Icon.new(:search, size: :sm)
          input(type: "search", name: "q", value: @q, placeholder: @placeholder, autocomplete: "off", data: { ink_raw: true })
        end
        div(class: "ink-table-toolbar__end") do
          @filters.each do |filter|
            label(class: "sr-only", for: "filter-#{filter[:name]}") { filter[:label] }
            select(id: "filter-#{filter[:name]}", name: filter[:name], class: "ink-filter", data: { ink_raw: true, action: "change->auto-submit#submit" }) do
              filter[:options].each do |(text, value)|
                option(value: value.to_s, selected: value.to_s == filter[:selected].to_s) { text }
              end
            end
          end
          @end&.call
        end
      end
    end
  end
end
