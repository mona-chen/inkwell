module Devise
  # Full HTML document for auth pages, rendered by the app's custom Devise controllers.
  class AuthLayout < ApplicationComponent
    include Phlex::Rails::Helpers::Flash

    def initialize(title:, subtitle: nil)
      @title = title
      @subtitle = subtitle
    end

    def view_template
      experience = Inkwell::AdminExperience.for(site: (defined?(Current) ? Current.site : nil))
      html lang: "en", data: { theme: "light", platform: experience.platform, admin: true } do
        head do
          meta charset: "utf-8"
          meta name: "viewport", content: "width=device-width,initial-scale=1"
          title { "#{@title} — #{experience.product_name}" }
          script { raw(safe(%((function(){try{var t=localStorage.getItem("inkwell-theme");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}document.documentElement.setAttribute("data-theme",t);document.documentElement.style.colorScheme=t;}catch(e){}})();))) }
          csrf_meta_tags
          csp_meta_tag
          stylesheet_link_tag "ink", "data-turbo-track": "reload"
          stylesheet_link_tag "tailwind", "data-turbo-track": "reload"
          stylesheet_link_tag "application", "data-turbo-track": "reload"
          stylesheet_link_tag "ink_admin", "data-turbo-track": "reload"
          stylesheet_link_tag "platform_ruut", "data-turbo-track": "reload" if experience.ruut?
          javascript_importmap_tags
        end
        body do
          render Ink::Flash.new(flash) if respond_to?(:flash)
          render Ink::AuthShell.new(title: @title, subtitle: @subtitle, product: experience.product_name, notice: platform_notice(experience)) { yield }
        end
      end
    end

    private

    # Convert customers never get an Inkwell password: they open Pages from Convert, which
    # signs them in. Say so on the sign-in screen instead of leaving them at a dead end.
    def platform_notice(experience)
      return unless experience.ruut?
      link = experience.back_link
      { text: "Open Pages from your Convert workspace to sign in.", href: link && (link[:href] || link["href"]), label: "Go to Convert" }
    end
  end
end
