# frozen_string_literal: true

module Admin
  # Plugins: one row each with what it does, a link to its settings when it has some, and an
  # on/off switch. Active plugins come first.
  class PluginsPage < ApplicationComponent
    ICONS = {
      "ai_writer" => :sparkles, "contact_form" => :mail, "convert" => :zap, "image_sources" => :images,
      "meta_capi" => :trending_up, "multisite" => :globe_2, "newsletter" => :at_sign,
      "page_builder" => :layout_template, "seo" => :search, "webhooks" => :webhook
    }.freeze

    def initialize(plugins:)
      @plugins = plugins
    end

    def view_template
      active = @plugins.count(&:active?)
      render PageHeader.new(title: "Plugins", count: @plugins.size, description: "Add features to your site. #{active} of #{@plugins.size} are on.")

      div(class: "ink-table-card mt-6") do
        @plugins.sort_by { |plugin| [plugin.active? ? 0 : 1, plugin.name.to_s] }.each { |plugin| render_row(plugin) }
      end
    end

    private

    def render_row(plugin)
      definition = Inkwell::PluginManager.find(plugin.slug)
      settings = settings_path(definition) if plugin.active?
      div(class: "ink-list-row ink-plugin-row#{" is-off" unless plugin.active?}") do
        span(class: "ink-name__icon ink-plugin-row__icon", aria: { hidden: "true" }) { render Icon.new(ICONS.fetch(plugin.slug.to_s, :puzzle), size: :sm) }
        div(class: "ink-list-row__body") do
          div(class: "flex items-center gap-2") do
            strong(class: "text-[14px] font-semibold") { plugin.name }
            span(class: "ink-plugin-row__version") { "v#{plugin.version}" }
          end
          p(class: "ink-plugin-row__description") { definition&.plugin_description }
        end
        div(class: "ink-list-row__end") do
          render Button.new("Settings", href: settings, variant: :ghost, size: :sm, icon: :settings_2) if settings
          form(action: plugin.active? ? deactivate_admin_plugin_path(plugin.slug) : activate_admin_plugin_path(plugin.slug), method: "post", class: "m-0") do
            input(type: "hidden", name: "authenticity_token", value: helpers.form_authenticity_token)
            button(type: "submit", role: "switch", class: "ink-switch", aria: { checked: plugin.active?.to_s, label: "#{plugin.active? ? "Turn off" : "Turn on"} #{plugin.name}" }, title: (plugin.active? ? "On" : "Off")) { span }
          end
        end
      end
    end

    def settings_path(definition)
      items = definition.respond_to?(:_admin_nav_items) ? Array(definition._admin_nav_items) : []
      items.map { |item| item[:path] }.compact.first
    end
  end
end
