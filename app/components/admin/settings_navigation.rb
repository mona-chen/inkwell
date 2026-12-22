# frozen_string_literal: true

module Admin
  # One list of everything that is a setting, grouped the way Convert's Settings is: the site
  # itself, the services it connects to, and housekeeping. Core sections come from
  # SettingsPage; plugins that register an "Extensions" nav item are integrations and live
  # here instead of crowding the main sidebar.
  module SettingsNavigation
    SITE = %w[general homepage discussion custom_css custom_scripts].freeze
    INTEGRATIONS = %w[api agents].freeze
    SYSTEM = %w[maintenance].freeze
    PLUGIN_SECTIONS = %w[Extensions Settings].freeze

    module_function

    def groups(site:, user:, experience:, sections:)
      core = ->(keys) { keys.filter_map { |key| (item = sections[key]) && { label: item[:label], href: "/admin/settings?section=#{key}", icon: item[:icon], key: key } } }
      [
        ["Site", core.call(SITE)],
        ["Integrations", core.call(INTEGRATIONS) + plugin_items(site: site, user: user, experience: experience)],
        ["System", core.call(SYSTEM)]
      ].reject { |(_label, items)| items.empty? }
    end

    def plugin_items(site:, user:, experience:)
      Inkwell::PluginManager.admin_nav_items.filter_map do |nav|
        next unless PLUGIN_SECTIONS.include?(nav[:section].to_s) && nav[:path].present?
        item = Admin::Shell.build_nav_item(nav, user: user, site: site)
        next unless item
        next if experience.hidden_path?(item[:path]) || experience.nav_hidden_path?(item[:path])
        next unless Admin::Shell.nav_path_allowed?(item[:path], user: user, site: site)

        { label: experience.nav_label(item[:path], item[:label]), href: item[:path], icon: item[:icon], key: item[:path] }
      end
    end

    # The plugin settings path the current request is on, if any — the admin layout wraps
    # those screens in the Settings frame so the side nav stays put.
    def plugin_path_for(request_path, site:, user:, experience:)
      plugin_items(site: site, user: user, experience: experience).map { |item| item[:href] }.find { |path| request_path == path || request_path.start_with?("#{path}/") }
    end
  end

  # Settings header and grouped side nav around a plugin's own settings screen.
  class SettingsFrame < ApplicationComponent
    def initialize(current:, site:, user:, experience:)
      @current = current
      @site = site
      @user = user
      @experience = experience
    end

    def view_template(&block)
      render PageHeader.new(title: "Settings", description: "Your site, the services it connects to, and housekeeping.")
      render SettingsLayout.new(id: "site-settings", title: nil) do |layout|
        layout.navigation(label: "Settings sections") do |navigation|
          SettingsNavigation.groups(site: @site, user: @user, experience: @experience, sections: visible_sections).each do |(label, items)|
            navigation.group(label)
            items.each { |item| navigation.item(item[:label], href: item[:href], icon: item[:icon], current: item[:key] == @current) }
          end
        end
        layout.content { div(class: "ink-settings__plugin") { yield } }
      end
    end

    private

    def visible_sections
      Admin::SettingsPage::SECTIONS.reject do |key, _item|
        (%w[custom_css custom_scripts].include?(key) && @site && !@site.capability?(:custom_code)) || @experience&.hidden_settings_section?(key)
      end
    end
  end
end
