module Inkwell
  # Mixin for plugin engines. Include this in a plugin's `lib/<name>/engine.rb` engine:
  #
  #   module Seo
  #     class Engine < ::Rails::Engine
  #       include Inkwell::Plugin
  #       isolate_namespace Seo
  #
  #       plugin_name "SEO Toolkit"
  #       plugin_description "Meta tags, sitemaps, and Open Graph for every post/page."
  #       plugin_version "1.0.0"
  #
  #       def on_activate
  #         Inkwell::Hooks.on_filter(:head_meta, source: plugin_slug) { |tags, post:| tags + Seo::MetaTagBuilder.new(post).tags }
  #       end
  #
  #       def on_deactivate
  #         Inkwell::Hooks.remove_source!(plugin_slug)
  #       end
  #     end
  #   end
  #
  # Engines must subclass `::Rails::Engine` *directly* so Rails' engine discovery
  # (`Rails::Engine.subclasses`, the railtie collection that wires view paths, migrations,
  # and routes) picks them up. `Inkwell::Plugin` is deliberately a module, not an engine
  # base class — an intermediate engine subclass would hide the real engines from Rails.
  module Plugin
    extend ActiveSupport::Concern

    class_methods do
      attr_reader :_plugin_name, :_plugin_description, :_plugin_version, :_admin_nav_items

      def plugin_name(val = nil)
        val ? (@_plugin_name = val) : @_plugin_name
      end

      def plugin_description(val = nil)
        val ? (@_plugin_description = val) : @_plugin_description
      end

      def plugin_version(val = nil)
        val ? (@_plugin_version = val) : @_plugin_version
      end

      # Optional capability a plugin needs for a site. Provisioning helpers use this to
      # avoid activating plugins a customer-tier site is not allowed to run.
      def plugin_required_capability(val = nil)
        val ? (@_plugin_required_capability = val) : @_plugin_required_capability
      end

      # Called by a plugin to add an entry to the admin sidebar, e.g.:
      #   register_admin_nav(label: "SEO", path: "/admin/plugins/seo/settings", icon: "search", section: "Site")
      #   register_admin_nav(label: "Sites", path: "/plugins/multisite/admin/sites", icon: "globe_2", admin_only: true, section: "Workspace")
      #
      # Plugins can nest items and/or attach beneath an existing parent:
      #   register_admin_nav(label: "Commerce", icon: "shopping_bag", section: "Site", children: [
      #     { label: "Orders", path: "/plugins/commerce/orders", icon: "receipt" },
      #     { label: "Products", path: "/plugins/commerce/products", icon: "package" }
      #   ])
      #   register_admin_nav(label: "Custom CSS", path: "/plugins/css", icon: "palette", section: "Site", parent: "Appearance")
      def register_admin_nav(label:, path: nil, icon: "puzzle-piece", admin_only: false, section: "Extensions", parent: nil, children: [], capability: nil, visible: nil)
        (@_admin_nav_items ||= []) << {
          label: label,
          path: path,
          icon: icon,
          admin_only: admin_only,
          section: section,
          parent: parent,
          children: normalize_nav_children(children),
          capability: capability,
          visible: visible
        }
      end

      # Definitions live on the engine class, not activation callbacks. Discovery is
      # evaluated per request so deactivation works in every web process immediately.
      def register_mcp_tool(name:, scope:, description:, schema:, read_only: false, capability: nil, &handler)
        @_mcp_tools ||= {}
        raise ArgumentError, "Duplicate MCP tool #{name}" if @_mcp_tools.key?(name)
        @_mcp_tools[name] = { scope: scope, description: description, schema: schema, read_only: read_only, capability: capability, handler: handler }
      end

      def mcp_tools
        @_mcp_tools || {}
      end

      def normalize_nav_children(children)
        Array(children).map do |child|
          {
            label: child[:label],
            path: child[:path],
            icon: child[:icon] || "puzzle-piece",
            admin_only: child[:admin_only] || false
          }
        end
      end

      # The stable identifier used for the InstalledPlugin record, admin routes, and hooks.
      # Defaults to the parameterized plugin_name, but plugins should set an explicit slug so
      # it survives display-name renames.
      def plugin_slug(val = nil)
        val ? (@_plugin_slug = val) : (@_plugin_slug || plugin_name.to_s.parameterize.underscore)
      end
    end

    def plugin_slug
      self.class.plugin_slug
    end

    # Subclasses override these.
    def on_activate; end
    def on_deactivate; end
  end
end
