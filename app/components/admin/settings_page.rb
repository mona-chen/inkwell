# frozen_string_literal: true

module Admin
  # Site settings. Two SettingsSections: General (site identity) and Homepage (what the
  # front page shows — WordPress "Settings → Reading").
  class SettingsPage < ApplicationComponent
    include Phlex::Rails::Helpers::ButtonTo

    SECTIONS = {
      "general" => { label: "General", icon: :sliders_horizontal, subtitle: "Identity and regional preferences" },
      "discussion" => { label: "Discussion", icon: :message_circle, subtitle: "How visitors register and comment" },
      "homepage" => { label: "Homepage", icon: :home, subtitle: "Choose the content visitors see first" },
      "custom_css" => { label: "Custom CSS", icon: :code, subtitle: "Additional styles for your public site" },
      "custom_scripts" => { label: "Custom Scripts", icon: :code, subtitle: "Scripts for your public site" },
      "agents" => { label: "AI agents", icon: :bot, subtitle: "Scoped access, plugin tools, and activity" },
      "api" => { label: "API", icon: :code, subtitle: "Read-only content API and access tokens" },
      "maintenance" => { label: "Maintenance", icon: :wrench, subtitle: "Caches, assets, and recovery tools" }
    }.freeze

    def initialize(site:, section: "general", new_token: nil, new_agent_secret: nil)
      @site = site
      @pages = site.pages.where(template_for: nil).published.ordered
      @section = SECTIONS.key?(section) ? section : "general"
      @new_token = new_token
      @new_agent_secret = new_agent_secret
    end

    def view_template
      render Toolbar.new do |toolbar|
        toolbar.leading do
          render ToolbarTitle.new(title: @section == "agents" ? "AI agents" : "Settings", subtitle: SECTIONS.fetch(@section).fetch(:subtitle))
        end
        if form_section?
          toolbar.trailing do
            render Button.new(
              "Save changes",
              variant: :primary,
              size: :sm,
              icon: :check,
              type: :submit,
              form: form_id,
              submission_indicator: :spinner,
              data: { turbo_submits_with: "Saving…" }
            )
          end
        end
      end

      render SettingsLayout.new(id: "site-settings") do |layout|
        layout.navigation(label: "Settings sections") do |navigation|
          visible_sections.each do |key, item|
            navigation.item(
              item.fetch(:label),
              href: admin_settings_path(section: key),
              icon: item.fetch(:icon),
              current: key == @section
            )
          end
        end
        layout.content { render_active_section }
      end
    end

    private

    # Custom CSS and custom scripts are code features gated by :custom_code.
    def visible_sections
      SECTIONS.reject do |key, _item|
        (%w[custom_css custom_scripts].include?(key) && @site && !@site.capability?(:custom_code)) ||
          experience&.hidden_settings_section?(key)
      end
    end

    def experience
      helpers.admin_experience if helpers.respond_to?(:admin_experience)
    end

    def render_custom_css_section
      render SettingsSection.new(title: "Site-wide custom CSS", description: "Applies to public pages, original imports, and frontend themes. Your admin and sign-in screens stay unaffected.") do |section|
        section.form do
          form_with(url: admin_settings_path(section: @section), method: :patch, scope: "settings", builder: Ink::FormBuilder, html: { id: form_id }) do |form|
            form.field(:custom_css, as: :textarea, label: "Custom CSS", value: setting_value("custom_css", ""), description: "Paste CSS only, without <style> tags. Save to apply it across this site. Clear the field and save to remove your overrides.", control_html: { rows: 18, spellcheck: false, class: "font-mono text-xs", placeholder: "/* Your site-wide styles */" })
          end
        end
      end
    end

    def render_custom_scripts_section
      render SettingsSection.new(title: "Site-wide custom scripts", description: "Add trusted analytics, integrations, or custom behavior to public pages, including original imports and frontend themes. Scripts do not run in admin, sign-in screens, or Builder previews.") do |section|
        section.form do
          form_with(url: admin_settings_path(section: @section), method: :patch, scope: "settings", builder: Ink::FormBuilder, html: { id: form_id }) do |form|
            form.field(:custom_scripts_head, as: :textarea, label: "Head scripts", value: setting_value("custom_scripts_head", ""), description: "Inserted at the end of <head>. Include <script> tags; external scripts can use src and defer. Only add code you trust.", control_html: { rows: 10, spellcheck: false, class: "font-mono text-xs", placeholder: '<script src="https://example.com/analytics.js" defer></script>' })
            form.field(:custom_scripts_body, as: :textarea, label: "Footer scripts", value: setting_value("custom_scripts_body", ""), description: "Inserted before </body>, after the page content. Include <script> tags. Clear and save to remove. Each field supports up to 64 KB.", control_html: { rows: 12, spellcheck: false, class: "font-mono text-xs", placeholder: "<script>\n  // Your custom JavaScript\n</script>" })
          end
        end
      end
    end

    def render_general_section
      render SettingsSection.new(
        id: "general-settings",
        title: "Site identity and defaults",
        description: "The public identity and publishing defaults shared across #{@site.name}."
      ) do |section|
        section.form do
          form_with(
            url: admin_settings_path(section: @section),
            method: :patch,
            scope: "settings",
            builder: Ink::FormBuilder,
            html: { id: form_id }
          ) do |form|
            form.group do
              form.field(:name, value: @site.name, label: "Site name")
              form.field(:tagline, value: setting_value("tagline"), label: "Tagline")
              form.field(:timezone, value: setting_value("timezone"), label: "Timezone")
            end

            form.group do
              render_logo_field
            end

            form.group do
              noscript { form.submit("Save settings") }
            end
          end
        end
      end
    end

    def render_logo_field
      logo = @site.logo_item
      div(data: { controller: "media-picker" }) do
        div(class: "mb-1 block text-xs font-medium text-muted-foreground") { "Site logo" }
        div(class: "flex items-center gap-4") do
          div(
            data: { media_picker_target: "preview" },
            class: "flex h-16 w-16 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted"
          ) do
            if logo
              img(src: logo.url, class: "h-full w-full object-contain", alt: "")
            else
              span(class: "text-xs text-muted-foreground") { "None" }
            end
          end
          div(class: "flex-1 space-y-2") do
            input(
              type: "text",
              name: "settings[site_logo]",
              value: setting_value("site_logo"),
              data: { media_picker_target: "urlField" },
              placeholder: "Logo media id, or pick below",
              class: "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/20"
            )
            button(
              type: "button",
              data: { action: "media-picker#open" },
              class: "inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
            ) do
              render Icon.new(:image, size: :sm)
              "Choose from media library"
            end
          end
        end

        render_logo_picker_dialog
      end
    end

    def render_logo_picker_dialog
      dialog(
        data: { media_picker_target: "dialog", action: "click->media-picker#backdropClose" },
        class: "m-auto w-[42rem] max-w-full rounded-2xl border border-border bg-background p-0 shadow-2xl backdrop:bg-black/40"
      ) do
        div do
          div(class: "flex items-center justify-between border-b border-border px-4 py-3") do
            h3(class: "text-sm font-semibold text-foreground") { "Choose a logo" }
            button(
              type: "button",
              data: { action: "media-picker#close" },
              aria: { label: "Close" },
              class: "rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            ) { render Icon.new(:x, size: :sm) }
          end
          div(class: "max-h-[60vh] overflow-y-auto") do
            turbo_frame_tag(
              "settings-logo-picker-frame",
              data: { media_picker_target: "frame", src: admin_media_path(picker: 1, logo: 1) }
            ) do
              div(class: "p-4 text-center text-sm text-muted-foreground") { "Loading…" }
            end
          end
        end
      end
    end

    def render_discussion_section
      render SettingsSection.new(
        id: "discussion-settings",
        title: "Discussion",
        description: "Control how visitors create accounts and interact with #{@site.name}."
      ) do |section|
        section.form do
          form_with(
            url: admin_settings_path(section: @section),
            method: :patch,
            scope: "settings",
            builder: Ink::FormBuilder,
            html: { id: form_id }
          ) do |form|
            form.group do
              form.field(
                :registration_mode,
                as: :select,
                label: "User registration",
                options: [
                  [ "Open — anyone can register", "open" ],
                  [ "Invite only", "invite_only" ],
                  [ "Closed", "closed" ]
                ],
                value: setting_value("registration_mode", "open")
              )
            end
            form.group do
              render Ink::Checkbox.new(
                label: "Enable comments",
                name: "settings[comments_enabled]",
                value: "1",
                unchecked_value: "0",
                checked: setting_value("comments_enabled") == "1" || setting_value("comments_enabled").nil?
              )
            end
            form.group do
              noscript { form.submit("Save discussion settings") }
            end
          end
        end
      end
    end

    def render_homepage_section
      render SettingsSection.new(
        id: "homepage-settings",
        title: "Homepage source",
        description: "Choose what visitors see when they arrive at your site's root URL."
      ) do |section|
        section.form do
          form_with(
            url: admin_settings_path(section: @section),
            method: :patch,
            scope: "settings",
            builder: Ink::FormBuilder,
            html: { id: form_id }
          ) do |form|
            form.group do
              render Ink::RadioButtonGroup.new(
                legend: "Your homepage displays",
                name: "settings[show_on_front]",
                options: [
                  Ink::Choice.new(label: "Your latest posts", value: "posts"),
                  Ink::Choice.new(label: "A static page", value: "page")
                ],
                value: setting_value("show_on_front", "posts")
              )
            end
            form.group do
              form.field(
                :page_on_front,
                as: :select,
                label: "Homepage page",
                options: @pages.map { |p| [ p.title, p.id.to_s ] },
                include_blank: "Select a page…",
                value: setting_value("page_on_front")
              )
            end
            form.group do
              noscript { form.submit("Save homepage") }
            end
          end
        end
      end
    end

    def agent_copy_field(label, value, secret: false)
      div(class: "flex gap-2", data: { controller: "clipboard" }) do
        input(type: "text", value: value, readonly: true, aria: { label: label }, class: "min-w-0 flex-1 rounded-md border border-border bg-background px-3 py-2 font-mono text-sm", data: { clipboard_target: "source", agent_secret: secret })
        button(type: "button", class: "rounded-md border border-border px-3 py-2 text-sm", data: { action: "clipboard#copy" }) { "Copy #{label.downcase}" }
      end
    end

    def render_agents_section
      render SettingsSection.new(title: "Connect an agent", description: "Set up an MCP client to work with this site.") do |section|
        section.form do
          div(class: "space-y-5") do
            endpoint = "#{helpers.request.base_url}/mcp"
            p(class: "text-sm font-medium") { "MCP server URL" }
            agent_copy_field("Server URL", endpoint)
            ol(class: "list-decimal space-y-1 pl-5 text-sm text-muted-foreground") do
              li { "Create a credential with the permissions your agent needs." }
              li { "Add the server URL in your MCP client using Streamable HTTP." }
              li { "Set the Authorization header to Bearer followed by the credential, then list tools." }
            end
            details(class: "rounded-lg border border-border p-4 text-sm") do
              summary(class: "cursor-pointer font-medium") { "Instructions for your agent" }
              instructions = "List available Inkwell tools first. Work in drafts and read current versions before editing. Ask before publishing or deploying. Preview changes before making them live."
              div(class: "mt-3 space-y-3", data: { controller: "clipboard" }) do
                p(class: "max-w-prose leading-relaxed text-muted-foreground") { instructions }
                button(type: "button", class: "rounded-md border border-border px-3 py-2", data: { action: "clipboard#copy", clipboard_value: instructions }) { "Copy instructions" }
              end
            end
            if @new_agent_secret.present?
              div(class: "space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-4") do
                p(class: "text-sm font-semibold") { "Credential created" }
                p(class: "text-sm text-muted-foreground") { "Copy it before leaving this page. You’ll only see it once." }
                agent_copy_field("Credential", @new_agent_secret, secret: true)
                div(data: { controller: "agent-check", agent_check_endpoint_value: endpoint }) do
                  button(type: "button", class: "rounded-md border border-border px-3 py-2 text-sm", data: { action: "agent-check#check" }) { "Test connection" }
                  p(role: "status", class: "mt-2 text-sm", data: { agent_check_target: "status" })
                end
              end
            end
          end
        end
      end
      agent_disclosure("Create a credential", "Credentials expire after 90 days.") do
            form_with(url: admin_agent_credentials_path, method: :post, builder: Ink::FormBuilder, html: { class: "space-y-4" }) do |form|
              form.field(:name, label: "Agent name", control_html: { placeholder: "Website assistant", required: true })
              fieldset(class: "grid gap-2 sm:grid-cols-2") do
                legend(class: "mb-3 text-sm font-medium") { "Permissions" }
                visible_scopes.each do |scope|
                  label(class: "flex items-start gap-3 rounded-md bg-muted/30 p-2 text-sm") do
                    input(type: "checkbox", name: "scopes[]", value: scope, checked: scope == "site:read", class: "mt-1 h-4 w-4 shrink-0 accent-primary")
                    span(class: "space-y-1") do
                      span(class: "block font-medium") { AgentCredential::SCOPE_DETAILS.fetch(scope).first }
                      span(class: "block text-xs text-muted-foreground") { AgentCredential::SCOPE_DETAILS.fetch(scope).last }
                    end
                  end
                end
              end
              render Button.new("Create agent credential", variant: :primary, type: :submit, size: :sm)
            end
      end
      render SettingsSection.new(title: "Manage credentials", description: "Review access and revoke credentials you no longer use.") do |section|
        section.form do
            credentials = @site.agent_credentials.order(id: :desc).to_a
            if credentials.empty?
              p(class: "text-sm text-muted-foreground") { "No agent credentials yet." }
            end
            credentials.each do |credential|
              div(class: "flex flex-wrap items-center justify-between gap-3 border-t border-border py-3") do
                div do
                  p(class: "text-sm font-medium") { credential.name }
                  p(class: "text-xs text-muted-foreground") { "#{credential.token_prefix}… · #{credential.revoked_at ? 'Revoked' : "Expires #{credential.expires_at.to_date}"}" }
                  div(class: "mt-2 flex flex-wrap gap-1") do
                    credential.scopes.each do |scope|
                      span(class: "rounded-md bg-muted px-2 py-1 text-xs") { AgentCredential::SCOPE_DETAILS.fetch(scope, [scope]).first }
                    end
                  end
                end
                unless credential.revoked_at
                  button_to("Revoke", admin_agent_credential_path(credential), method: :delete, class: "text-sm text-destructive", data: { turbo_confirm: "Revoke this agent's access?" })
                end
              end
            end
        end
      end
      agent_disclosure("Plugin tools", "Tools available through this site’s MCP connection.") do
          engines = Inkwell::PluginManager.discovered.select { |engine| engine.mcp_tools.any? && AgentAccess::Registry.plugin_active?(@site, engine.plugin_slug) }
          if engines.empty?
            p(class: "text-sm text-muted-foreground") { "No active Rails plugins expose MCP tools yet." }
          end
          engines.each do |engine|
            div(class: "space-y-1 border-b border-border py-3") do
              p(class: "text-sm font-medium") { engine.plugin_name }
              engine.mcp_tools.each_key { |name| code(class: "block break-all text-xs text-muted-foreground") { "#{engine.plugin_slug}.#{name}" } }
            end
          end
      end
      if @site.capability?(:live_plugins)
        agent_disclosure("Plugin deployments", "Manage live frontend releases.") do
            if @site.live_plugins.none?
              p(class: "text-sm text-muted-foreground") { "No live plugin releases. An agent with plugins:deploy can stage and activate a CSS/JavaScript package through MCP." }
            end
            @site.live_plugins.includes(:active_release).order(:slug).each do |plugin|
              p(class: "text-sm") { "#{plugin.slug} · #{plugin.active_release ? "Live: #{plugin.active_release.manifest['version']}" : 'Inactive'} · #{plugin.releases.count} releases" }
              form_with(url: admin_live_plugin_path(plugin), method: :patch, builder: Ink::FormBuilder, html: { class: "mt-3 mb-5 space-y-3" }) do |form|
                form.hidden_field(:expected_active_release_id, value: plugin.active_release_id, id: "plugin_#{plugin.id}_expected_release")
                label(for: "plugin_#{plugin.id}_release", class: "block text-xs font-medium") { "Deploy #{plugin.slug}" }
                form.field(:release_id, as: :select, label: false, control_html: { id: "plugin_#{plugin.id}_release" }, value: plugin.active_release_id.to_s, options: [["Disabled", ""]] + plugin.releases.order(id: :desc).map { |release| ["#{release.manifest['version']} · release #{release.id}", release.id.to_s] })
                render Button.new("Apply release", variant: :secondary, type: :submit, size: :sm, data: { turbo_confirm: "Change this plugin on the public site?" })
              end
            end
        end
      end
      agent_disclosure("Recent activity", "Review tool calls and their outcomes.") do
          if @site.agent_activities.none?
            p(class: "text-sm text-muted-foreground") { "Agent tool calls will appear here after a connection is used." }
          end
          @site.agent_activities.order(id: :desc).limit(30).each do |event|
            div(class: "flex flex-wrap justify-between gap-2 border-b border-border py-2 text-xs") do
              span(class: "font-mono") { event.tool }
              span(class: "text-muted-foreground") { "#{event.status} · #{event.created_at.strftime('%b %-d, %H:%M')}" }
            end
          end
      end
    end

    def agent_disclosure(title, description, &block)
      details(class: "mb-3 rounded-xl border border-border bg-card") do
        summary(class: "cursor-pointer px-4 py-3 text-sm font-semibold") do
          plain title
          span(class: "ml-2 font-normal text-muted-foreground") { description }
        end
        div(class: "border-t border-border p-4", &block)
      end
    end

    def visible_scopes
      return AgentCredential::SCOPES if @site.capability?(:mcp_write)

      AgentCredential::SCOPES.select { |scope| AgentCredential::READ_ONLY_SCOPES.include?(scope) }
    end

    def render_api_section
      api_base = "#{helpers.request&.protocol}#{@site.domain}/api/v1"
      tokens = @site.api_tokens.order(created_at: :desc)

      render SettingsSection.new(
        id: "api-settings",
        title: "Content API",
        description: "A read-only JSON API for #{@site.name}. Published content is public; a token unlocks drafts and unpublished content."
      ) do |section|
        section.form do
          div(class: "space-y-4") do
            div(class: "rounded-lg border border-border bg-muted/30 p-3") do
              p(class: "text-[11px] font-medium uppercase tracking-wide text-muted-foreground") { "Base URL" }
              p(class: "mt-1 font-mono text-sm text-foreground") { api_base }
              p(class: "mt-1 text-xs text-muted-foreground") { "Endpoints: /site · /posts · /pages · /media · /taxonomies · /menus" }
            end

            if @new_token.present?
              div(class: "rounded-lg border border-emerald-300 bg-emerald-50 p-3") do
                p(class: "text-sm font-semibold text-emerald-800") { "Copy this token now — it won't be shown again." }
                code(class: "mt-2 block break-all rounded-md bg-white px-3 py-2 font-mono text-sm text-emerald-900") { @new_token }
              end
            end

            form_with(url: admin_api_tokens_path, method: :post, class: "flex items-end gap-2") do |f|
              div(class: "flex-1 space-y-1.5") do
                label(for: "api_token_name", class: "block text-xs font-medium text-muted-foreground") { "New token name" }
                f.text_field :name,
                  id: "api_token_name",
                  value: nil,
                  placeholder: "Next.js frontend",
                  class: "h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/20"
              end
              f.submit "Create token", class: "inline-flex h-9 cursor-pointer items-center justify-center rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
            end

            if tokens.any?
              div(class: "divide-y divide-border rounded-lg border border-border") do
                tokens.each do |token|
                  div(class: "flex items-center justify-between gap-3 px-3 py-2.5") do
                    div(class: "min-w-0") do
                      p(class: "text-sm font-medium text-foreground") { token.name }
                      p(class: "font-mono text-xs text-muted-foreground") { token.masked }
                    end
                    div(class: "flex shrink-0 items-center gap-3") do
                      span(class: "text-xs text-muted-foreground") do
                        if token.last_used_at
                          "Used #{helpers.time_ago_in_words(token.last_used_at)} ago"
                        else
                          "Never used"
                        end
                      end
                      button_to("Revoke", admin_api_token_path(token), method: :delete,
                        class: "text-xs text-muted-foreground hover:text-destructive transition-colors",
                        data: { turbo_confirm: "Revoke #{token.name}? Any app using it will lose access." })
                    end
                  end
                end
              end
            else
              p(class: "text-sm text-muted-foreground") { "No tokens yet. Create one to let a frontend read drafts." }
            end
          end
        end
      end
    end

    def render_maintenance_section
      render Ink::DangerZone.new(
        title: "Maintenance",
        description: "Clear caches and force freshly-compiled assets. Use when edits aren't showing up due to cached styles, fragments, or render output."
      ) do |zone|
        zone.confirmation do
          render ButtonTo.new(
            "Clear cache & refresh assets",
            href: purge_cache_admin_settings_path,
            method: :post,
            variant: :destructive,
            icon: :trash,
            data: { turbo_confirm: "Clear the application cache? Pages will re-render fresh on the next visit." }
          )
        end
      end
    end

    def setting_value(key, default = nil)
      @site.setting(key, default)
    end

    def render_active_section
      case @section
      when "discussion" then render_discussion_section
      when "homepage" then render_homepage_section
      when "custom_css" then render_custom_css_section
      when "custom_scripts" then render_custom_scripts_section
      when "agents" then render_agents_section
      when "api" then render_api_section
      when "maintenance" then render_maintenance_section
      else render_general_section
      end
    end

    def form_section?
      !%w[maintenance api agents].include?(@section)
    end

    def form_id
      "#{@section}-settings-form"
    end
  end
end
