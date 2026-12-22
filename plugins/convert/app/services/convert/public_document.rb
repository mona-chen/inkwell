# frozen_string_literal: true

module Convert
  # Nokogiri post-processor for public HTML: annotates the body with the page identity
  # used by the visitor beacon, makes sure the visitor script exists (including for static
  # themes that do not render the Rails layouts), points Convert form containers at the
  # site's current Convert URL, loads Convert's own form embed script once per page, and
  # injects the "Made with Ruut" badge when the plan does not remove branding.
  module PublicDocument
    module_function

    def apply!(document, site:, controller: nil, request: nil)
      return document unless site
      return document unless site.respond_to?(:convert_site_link)

      link = site.convert_site_link
      return document unless link&.active?

      body = document.at_css("body")
      return document unless body

      decorate_body!(body, site, controller)
      decorate_forms!(document, body, site, link)
      ensure_visitor_script!(document, body)
      ensure_branding!(document, body, link)
      document
    end

    def decorate_body!(body, site, controller)
      body["data-convert-site-id"] = site.id.to_s
      record = current_record(controller)
      return unless record

      body["data-convert-page-id"] = record.id.to_s if record.respond_to?(:id)
      body["data-convert-page-title"] = record.title.to_s if record.respond_to?(:title)
    end

    def current_record(controller)
      return nil unless controller

      controller.instance_variable_get(:@page) || controller.instance_variable_get(:@post)
    end

    def decorate_forms!(document, body, site, link)
      containers = document.css("[data-convert-form]")
      return if containers.empty?

      convert_url = link.effective_convert_url.to_s
      containers.each do |container|
        container["data-convert-url"] = convert_url if convert_url.present?
        container["data-convert-site-id"] = site.id.to_s
      end

      return if convert_url.blank?
      return if document.at_css("script[data-convert-form-script]")

      body.add_child(Nokogiri::HTML5.fragment(Convert::PublicScripts.form_script_tag(convert_url)))
    end

    def ensure_visitor_script!(document, body)
      return if document.at_css("script[data-convert-visitor]")

      body.add_child(Nokogiri::HTML5.fragment(Convert::PublicScripts.visitor_script))
    end

    def ensure_branding!(document, body, link)
      return if link.remove_branding?
      return if document.at_css("[data-convert-branding]")

      body.add_child(Nokogiri::HTML5.fragment(branding_badge(link)))
    end

    def branding_badge(link)
      target = link.effective_convert_url.presence || "https://ruut.chat"
      escaped_target = ERB::Util.html_escape(target)
      <<~HTML
        <div data-convert-branding class="ink-convert-branding" style="position:fixed;right:12px;bottom:12px;z-index:2147483000;font:500 12px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:rgba(15,23,42,.86);color:#fff;padding:6px 10px;border-radius:999px;box-shadow:0 2px 10px rgba(0,0,0,.18)">
          <a href="#{escaped_target}" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:none">Made with Ruut</a>
        </div>
      HTML
    end
  end
end
