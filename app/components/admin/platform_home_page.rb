module Admin
  # Home for platform (Ruut Pages) sites: the live site, plan usage, recent pages as
  # visual cards, a launch checklist and the Convert features pages feed into. Replaces the
  # blog-centred overview, which is about posts, comments and authors.
  class PlatformHomePage < ApplicationComponent
    RECENT_LIMIT = 7

    def initialize(site:, user:, experience:)
      @site = site
      @user = user
      @experience = experience
      @usage = experience.usage_for_site
    end

    def view_template
      div(class: "ph") do
        render_hero
        render_site_strip
        render_stats
        div(class: "ph-grid") do
          render_recent_pages
          div(class: "grid gap-6") do
            render_launch_steps
            render_connect
          end
        end
      end
    end

    private

    def render_hero
      div(class: "ph-hero") do
        div do
          div(class: "ph-eyebrow") { "Pages" }
          h1 { greeting }
          p { "Build landing pages and funnels that turn visitors into contacts. Every form and visit flows straight into Convert." }
        end
        div(class: "ph-actions") do
          render Button.new("View site", href: site_url, variant: :outline, size: :sm, icon: :external_link, target: "_blank", rel: "noopener")
          render Button.new("New page", href: new_admin_page_path, variant: :primary, size: :sm, icon: :plus) if can_create_page?
        end
      end
    end

    def greeting
      first = @user&.name.to_s.split.first
      first.present? ? "Welcome back, #{first}" : "Welcome back"
    end

    def render_site_strip
      div(class: "ph-site") do
        div(class: "min-w-0") do
          div(class: "ph-site-url") do
            span(class: published_count.positive? ? "ph-live-dot" : "ph-live-dot", style: (published_count.positive? ? nil : "background: var(--muted-foreground)"))
            a(href: site_url, target: "_blank", rel: "noopener") { @site.public_host }
          end
          div(class: "ph-site-meta") do
            if published_count.positive?
              plain "Live · #{helpers.pluralize(published_count, 'published page')}"
            else
              plain "Not live yet · publish a page to go live"
            end
            plain " · Free subdomain" if @site.custom_domains.none?
          end
        end
        if domain_limit.to_i.positive? && @site.custom_domains.none?
          render Button.new("Connect your domain", href: admin_settings_path, variant: :outline, size: :sm, icon: :globe)
        elsif domain_limit.to_i.zero?
          a(href: upgrade_url, class: "ph-link") { "Use your own domain" } if upgrade_url
        end
      end
    end

    def render_stats
      div(class: "ph-stats-head") do
        span(class: "ph-eyebrow") { "Your plan" }
        a(href: "/convert/settings", class: "ph-link") { "Plan details" }
      end
      div(class: "ph-stats") do
        stat("Pages", pages_used, limit: pages_limit, detail: pages_limit ? "of #{pages_limit} on your plan" : "No limit")
        stat("Published", published_count, detail: "Visible to visitors")
        stat("Drafts", drafts_count, detail: drafts_count.zero? ? "Nothing waiting" : "Ready when you are")
        stat("Custom domains", domains_used, limit: domain_limit, detail: domain_limit.to_i.zero? ? "Not on your plan" : "of #{domain_limit} on your plan")
      end
    end

    def stat(label, value, detail:, limit: nil)
      div(class: "ph-stat") do
        div(class: "ph-stat-label") { label }
        div(class: "ph-stat-value") { value.to_s }
        div(class: "ph-stat-detail") { detail }
        render_meter(value, limit) if limit.to_i.positive?
      end
    end

    def render_meter(value, limit)
      ratio = [ value.to_f / limit.to_f, 1.0 ].min
      tone = if ratio >= 1 then " is-full" elsif ratio >= 0.8 then " is-near" else "" end
      div(class: "ph-meter#{tone}", role: "meter", aria: { valuenow: value, valuemin: 0, valuemax: limit, label: "Usage" }) do
        span(style: "width: #{(ratio * 100).round}%")
      end
    end

    def render_recent_pages
      section(class: "ph-panel", aria: { label: "Your pages" }) do
        div(class: "ph-panel-head") do
          div do
            h2 { "Your pages" }
            p { "Pick up where you left off." }
          end
          a(href: admin_pages_path, class: "ph-link") { "All pages" }
        end
        div(class: "ph-pages") do
          recent_pages.each { |page| render_page_card(page) }
          render_new_page_card if can_create_page?
        end
      end
    end

    def render_page_card(page)
      a(href: "/builder/page/#{page.id}", class: "ph-page", title: "Edit #{page.title} in the builder") do
        div(class: "ph-page-thumb", aria: { hidden: true }) do
          i; i; i; b
        end
        div(class: "ph-page-body") do
          div(class: "ph-page-title") { page.title.presence || "Untitled page" }
          div(class: "ph-page-meta") do
            status_badge(page)
            span { "Edited #{helpers.time_ago_in_words(page.updated_at)} ago" }
          end
        end
      end
    end

    def render_new_page_card
      a(href: new_admin_page_path, class: "ph-new-page") do
        div do
          render Ink::Icon.new(:plus, size: :sm)
          strong { recent_pages.any? ? "New page" : "Create your first page" }
          span(class: "text-xs") { "Start from a template or a blank canvas" }
        end
      end
    end

    def status_badge(page)
      case page.status.to_s
      when "published" then span(class: "ph-badge is-live") { "Live" }
      when "scheduled" then span(class: "ph-badge is-scheduled") { "Scheduled" }
      else span(class: "ph-badge is-draft") { "Draft" }
      end
    end

    def render_launch_steps
      steps = launch_steps
      done = steps.count { |step| step[:done] }
      section(class: "ph-panel", aria: { label: "Launch checklist" }) do
        div(class: "ph-panel-head") do
          div do
            h2 { done == steps.size ? "You're live" : "Launch checklist" }
            p { done == steps.size ? "Everything's set. Keep building." : "A few steps to a site that converts." }
          end
          div(class: "ph-progress") do
            span { "#{done}/#{steps.size}" }
            render_meter(done, steps.size)
          end
        end
        ol(class: "ph-steps") do
          steps.each do |step|
            li(class: "ph-step#{' is-done' if step[:done]}") do
              a(href: step[:href]) do
                span(class: "ph-step-check", aria: { hidden: true }) { "✓" }
                div do
                  div(class: "ph-step-title") { step[:title] }
                  div(class: "ph-step-detail") { step[:detail] }
                end
                render Ink::Icon.new(:chevron_right, size: :xs)
              end
            end
          end
        end
      end
    end

    def launch_steps
      checklist = @site.setup_checklist
      convert = convert_url
      [
        { title: "Add your brand", detail: "Logo, colours and fonts", done: checklist[:identity], href: allowed_or_home(admin_settings_path) },
        { title: "Build your first page", detail: "Start from a template", done: checklist[:page], href: new_admin_page_path },
        { title: "Add a Convert form", detail: "Capture leads on your page", done: form_on_any_page?, href: convert ? "#{convert}/forms" : admin_pages_path },
        { title: "Set your homepage", detail: "What visitors see first", done: checklist[:homepage], href: allowed_or_home(admin_settings_path) },
        { title: "Publish", detail: "Go live on #{@site.public_host}", done: checklist[:publication], href: admin_pages_path }
      ]
    end

    def render_connect
      convert = convert_url
      return unless convert

      section(class: "ph-panel", aria: { label: "Connected in Convert" }) do
        div(class: "ph-panel-head") do
          div do
            h2 { "Connected in Convert" }
            p { "Pages feed the rest of your workspace." }
          end
        end
        div(class: "ph-connect") do
          connect_link(:clipboard_list, "Forms", "Build the forms you place on pages", "#{convert}/forms")
          connect_link(:workflow, "Automations", "Follow up when someone visits or signs up", "#{convert}/automations")
          connect_link(:users, "Contacts", "See everyone your pages captured", "#{convert}/contact_lists")
        end
      end
    end

    def connect_link(icon, title, detail, href)
      a(href: href) do
        span(class: "ph-connect-icon", aria: { hidden: true }) { render Ink::Icon.new(icon, size: :sm) }
        div do
          div(class: "ph-connect-title") { title }
          div(class: "ph-connect-detail") { detail }
        end
        render Ink::Icon.new(:arrow_up_right, size: :xs)
      end
    end

    # --- data ---------------------------------------------------------------

    def pages_scope
      @pages_scope ||= @site.pages.where(template_for: nil).where.not(status: "trashed")
    end

    def recent_pages
      @recent_pages ||= pages_scope.order(updated_at: :desc).limit(RECENT_LIMIT).to_a
    end

    def published_count
      @published_count ||= pages_scope.where(status: "published").count
    end

    def drafts_count
      @drafts_count ||= pages_scope.where(status: "draft").count
    end

    def pages_used
      Array(@usage[:pages]).first || pages_scope.count
    end

    def pages_limit
      Array(@usage[:pages])[1]
    end

    def domains_used
      Array(@usage[:custom_domains]).first || @site.custom_domains.count
    end

    def domain_limit
      Array(@usage[:custom_domains])[1]
    end

    def convert_url
      @usage[:convert_url].presence
    end

    def upgrade_url
      convert_url && "#{convert_url}/settings/billing"
    end

    def form_on_any_page?
      pages_scope.where("content::text LIKE ?", "%data-convert-form%").exists?
    rescue ActiveRecord::StatementInvalid
      false
    end

    def can_create_page?
      return true if pages_limit.to_i.zero?

      pages_used.to_i < pages_limit.to_i
    end

    def allowed_or_home(path)
      Admin::Shell.nav_path_allowed?(path, user: @user, site: @site) ? path : admin_pages_path
    end

    def site_url
      "#{helpers.request.protocol}#{@site.public_host}#{port_suffix}/"
    end

    def port_suffix
      port = helpers.request.port
      [ 80, 443 ].include?(port) ? "" : ":#{port}"
    end
  end
end
