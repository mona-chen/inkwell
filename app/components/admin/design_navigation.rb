module Admin
  class DesignNavigation < ApplicationComponent
    def initialize(current:)
      @current = current
    end

    def view_template
      items = [ ["Overview", "/admin/design", "overview"], ["Templates", "/admin/templates", "templates"],
        ["Header & footer", "/admin/design?section=parts", "parts"], ["Styles", "/admin/design?section=styles", "styles"],
        ["Navigation", "/admin/menus", "navigation"], ["Widgets", "/admin/widgets", "widgets"],
        ["Themes", "/admin/themes", "themes"] ].reject { |(_label, path, _key)| experience&.hidden_path?(path) }
      render Tabs.new(label: "Site design", items: items.map { |(label, path, key)| { label: label, href: path, active: @current == key } })
    end

    private

    def experience
      helpers.admin_experience if helpers.respond_to?(:admin_experience)
    end
  end
end
