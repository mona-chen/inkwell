module Funnels
  class Engine < ::Rails::Engine
    include Inkwell::Plugin
    isolate_namespace Funnels

    plugin_name "Funnels"
    plugin_description "Turn pages into step-by-step funnels: landing, opt-in, sales, thank you. Forms move visitors to the next step, and each step shows where people drop off."
    plugin_version "1.0.0"

    register_admin_nav(label: "Funnels", path: "/plugins/funnels", icon: "filter", section: "Publish")

    def on_activate
      Inkwell::Hooks.on_filter(:public_document_applies, source: plugin_slug) do |value, site:|
        value || Funnels::PublicDocument.applies?(site)
      end
      Inkwell::Hooks.on_filter(:public_document, source: plugin_slug, priority: 30) do |document, site:, controller:, request:|
        Funnels::PublicDocument.apply!(document, site: site, controller: controller)
      end
    end

    def on_deactivate
      Inkwell::Hooks.remove_source!(plugin_slug)
    end
  end
end
