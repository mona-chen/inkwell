module Admin
  class Layout < ApplicationComponent
    def initialize(title: "Home", user: nil, current_site: nil)
      @title = title
      @user = user || (defined?(current_user) ? current_user : nil)
      @current_site = current_site || (defined?(Current) ? Current.site : nil)
      @experience = Inkwell::AdminExperience.for(site: @current_site, user: @user)
      @title = @experience.title_for(@title)
    end

    def view_template
      html lang: "en", data: { theme: "light", platform: @experience.platform, admin: true } do
        head do
          meta charset: "utf-8"
          meta name: "viewport", content: "width=device-width,initial-scale=1"
          title { "#{@title} — #{@experience.product_name}" }
          csrf_meta_tags
          csp_meta_tag
          script { raw(safe(theme_bootstrap_script)) }
          stylesheet_link_tag "ink", "data-turbo-track": "reload"
          stylesheet_link_tag "tailwind", "data-turbo-track": "reload"
          stylesheet_link_tag "application", "data-turbo-track": "reload"
          stylesheet_link_tag "ink_admin", "data-turbo-track": "reload"
          stylesheet_link_tag "platform_ruut", "data-turbo-track": "reload" if @experience.ruut?
          Array(Inkwell::Hooks.filter(:admin_stylesheet_tags, [])).each do |css|
            style { raw(safe(css.to_s)) }
          end
          javascript_importmap_tags
        end
        body do
          render Ink::Flash.new(flash) if respond_to?(:flash)
          render Ink::Shell.new do |shell|
            shell.navigation do
              render Navigation.new(groups: nav_groups, user: @user, current_site: @current_site, experience: @experience)
            end
            shell.topbar do
              render Topbar.new(title: @title, user: @user, current_site: @current_site, experience: @experience)
            end
            shell.main do
              if (settings_path = plugin_settings_path)
                render SettingsFrame.new(current: settings_path, site: @current_site, user: @user, experience: @experience) { yield }
              else
                yield
              end
            end
          end
        end
      end
    end

    private

    def plugin_settings_path
      return unless @user && @current_site
      SettingsNavigation.plugin_path_for(helpers.request.path, site: @current_site, user: @user, experience: @experience)
    rescue StandardError
      nil
    end

    # Applies the saved theme before the browser paints. The toggle itself lives in
    # app/javascript/controllers/appearance_controller.js, but Stimulus only connects after
    # the module graph loads — without this inline pass every admin page paints light and
    # then flips, which flashes on navigation. Reads the same `inkwell-theme` key the toggle
    # persists, and falls back to the OS preference on a first visit.
    def theme_bootstrap_script
      <<~JS
        (function(){try{var t=localStorage.getItem("inkwell-theme");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}document.documentElement.setAttribute("data-theme",t);document.documentElement.style.colorScheme=t;}catch(e){}})();
      JS
    end

    def nav_groups
      Admin::Shell.build_nav_groups(user: @user, pending_count: Comment.joins(:post).where(posts: { site_id: @current_site&.id }).pending.count, site: @current_site, experience: @experience)
    end
  end
end
