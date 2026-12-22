# frozen_string_literal: true

module Convert
  # Plan details for a Convert-linked site: what the workspace's plan includes for Pages
  # and where to change it. Convert owns plans and billing, so everything here is read-only
  # and secrets are never displayed.
  class SettingsPage < ApplicationComponent
    FEATURES = [
      [ "max_pages", "Pages", :count ],
      [ "max_funnels", "Funnels", :count ],
      [ "custom_domains", "Custom domains", :count ],
      [ "monthly_visitors", "Visitors a month", :count ],
      [ "custom_code", "Custom code", :flag ],
      [ "remove_branding", "Remove “Made with Ruut”", :flag ]
    ].freeze

    def initialize(site:, link:)
      @site = site
      @link = link
    end

    def view_template
      render Toolbar.new do |toolbar|
        toolbar.leading do
          render Admin::ToolbarTitle.new(title: "Plan details", subtitle: "What your #{plan_name} plan includes for Pages.")
        end
        toolbar.trailing do
          render Button.new("Change plan", href: billing_url, variant: :primary, size: :sm, icon: :arrow_up_right)
        end
      end

      render_status_section
      render_plan_section
    end

    private

    def render_status_section
      render Ink::SettingsSection.new(
        title: "Workspace",
        description: "Pages is part of your Convert workspace. Your team, billing and contacts are managed there."
      ) do |section|
        section.form do
          div(class: "space-y-4") do
            detail_row("Status") { render Badge.new(status_label, color: status_color, size: :md) }
            detail_row("Site address") { span(class: "text-sm") { @site.public_host.to_s } }
            detail_row("Plan") { span(class: "text-sm font-medium") { plan_name } }
            div(class: "pt-1") do
              render Button.new("Return to Convert", href: convert_url, variant: :outline, size: :sm, icon: :arrow_left)
            end
          end
        end
      end
    end

    def render_plan_section
      render Ink::SettingsSection.new(title: "Included in your plan", description: "Upgrade in Convert to raise a limit.") do |section|
        section.form do
          rows = FEATURES.select { |key, _label, _kind| entitlements.key?(key) }
          if rows.any?
            div(class: "divide-y divide-border rounded-lg border border-border") do
              rows.each do |key, label, kind|
                detail_row(label, compact: true) do
                  span(class: "text-sm text-muted-foreground") { display_value(entitlements[key], kind) }
                end
              end
            end
          else
            p(class: "text-sm text-muted-foreground") { "Your plan details will appear here once Convert finishes setting up this site." }
          end
        end
      end
    end

    def entitlements
      @entitlements ||= @link.entitlements.is_a?(Hash) ? @link.entitlements : {}
    end

    def plan_name
      entitlements["plan"].to_s.presence&.titleize || "current"
    end

    def detail_row(label, compact: false)
      div(class: compact ? "flex items-center justify-between gap-4 px-3 py-2.5" : "flex items-center justify-between gap-4") do
        span(class: "text-sm font-medium text-foreground") { label }
        yield
      end
    end

    def display_value(value, kind)
      if kind == :flag
        value ? "Included" : "Not included"
      elsif value.is_a?(Numeric) && value.zero?
        "Not included"
      elsif value.nil?
        "—"
      else
        helpers.number_with_delimiter(value)
      end
    end

    def status_label
      { "active" => "Live", "suspended" => "Paused", "deleted" => "Closed" }.fetch(@link.status.to_s, @link.status.to_s.titleize)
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

    def billing_url
      "#{convert_url.to_s.chomp('/')}/wallet/billing"
    end
  end
end
