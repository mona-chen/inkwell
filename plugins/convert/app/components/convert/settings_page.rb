# frozen_string_literal: true

module Convert
  # Read-only Convert connection details for a linked site: status, organisation id,
  # entitlements snapshot, and a link back to Convert. Secrets are never displayed.
  class SettingsPage < ApplicationComponent
    ENTITLEMENT_LABELS = {
      "plan" => "Plan",
      "max_pages" => "Maximum pages",
      "max_funnels" => "Maximum funnels",
      "custom_domains" => "Custom domains",
      "custom_code" => "Custom code",
      "remove_branding" => "Remove branding",
      "monthly_visitors" => "Monthly visitors"
    }.freeze

    def initialize(site:, link:)
      @site = site
      @link = link
    end

    def view_template
      render Toolbar.new do |toolbar|
        toolbar.leading do
          render Admin::ToolbarTitle.new(
            title: "Convert",
            subtitle: "Pages hosting connection for #{@site.name}"
          )
        end
      end

      render_settings_section
      render_entitlements_section
    end

    private

    def render_settings_section
      render Ink::SettingsSection.new(
        title: "Connection",
        description: "This site is managed through Convert. Plan, people, and billing live in Convert."
      ) do |section|
        section.form do
          div(class: "space-y-4") do
            detail_row("Status") do
              render Badge.new(@link.status.titleize, color: status_color, size: :md)
            end
            detail_row("Organisation ID") { span(class: "font-mono text-sm") { @link.organisation_id.to_s } }
            detail_row("Site domain") { span(class: "text-sm") { @site.domain.to_s } }
            detail_row("Convert URL") { span(class: "text-sm break-all") { convert_url } }
            div(class: "pt-1") do
              a(
                href: convert_url,
                target: "_blank",
                rel: "noopener noreferrer",
                class: "inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
              ) { "Return to Convert" }
            end
          end
        end
      end
    end

    def render_entitlements_section
      render Ink::SettingsSection.new(
        title: "Entitlements",
        description: "Read-only snapshot of the limits Convert sends to Inkwell."
      ) do |section|
        section.form do
          if entitlements.any?
            div(class: "divide-y divide-border rounded-lg border border-border") do
              entitlements.each do |key, value|
                detail_row(ENTITLEMENT_LABELS.fetch(key, key.to_s.tr("_", " ").capitalize), compact: true) do
                  span(class: "text-sm text-muted-foreground") { display_value(value) }
                end
              end
            end
          else
            p(class: "text-sm text-muted-foreground") { "No entitlements have been sent yet." }
          end
        end
      end
    end

    def entitlements
      hash = @link.entitlements.is_a?(Hash) ? @link.entitlements : {}
      ordered = ENTITLEMENT_LABELS.keys.filter_map { |key| [ key, hash[key] ] if hash.key?(key) }
      remaining = hash.keys - ENTITLEMENT_LABELS.keys
      ordered + remaining.map { |key| [ key, hash[key] ] }
    end

    def detail_row(label, compact: false)
      div(class: compact ? "flex items-center justify-between gap-4 px-3 py-2.5" : "flex items-center justify-between gap-4") do
        span(class: "text-sm font-medium text-foreground") { label }
        yield
      end
    end

    def display_value(value)
      case value
      when true then "Yes"
      when false then "No"
      when nil then "—"
      else value.to_s
      end
    end

    def status_color
      case @link.status
      when "active" then :success
      when "suspended" then :warning
      when "deleted" then :danger
      else :neutral
      end
    end

    def convert_url
      @link.effective_convert_url.presence || Convert::Config.convert_url.presence || "https://ruut.chat"
    end
  end
end
