# frozen_string_literal: true

module Convert
  # Nokogiri post-processor for public HTML: annotates the body with the page identity
  # used by the visitor beacon, makes sure the visitor script exists (including for static
  # themes that do not render the Rails layouts), points Convert form containers at the
  # site's current Convert URL, loads Convert's own form embed script once per page, and
  # injects the "Made with Ruut" badge when the plan does not remove branding.
  module PublicDocument
    RUUT_MARK = <<~SVG.delete("\n").freeze
      <svg viewBox="0 0 35 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs><linearGradient id="ruut-badge-tail" x1="19.89" y1="30.4" x2="32.65" y2="30.89" gradientUnits="userSpaceOnUse"><stop stop-color="#8932F7"/><stop offset="1" stop-color="#D688CD"/></linearGradient>
      <linearGradient id="ruut-badge-disc" x1="34.97" y1="34.47" x2="12.1" y2="10.98" gradientUnits="userSpaceOnUse"><stop stop-color="#8932F7"/><stop offset="1" stop-color="#D688CD"/></linearGradient></defs>
      <path d="M34.1548 35.3561L23.0158 32.0713L31.43 24.0671L34.1548 35.3561Z" fill="url(#ruut-badge-tail)"/>
      <path d="M17.2148 0C26.7226 0 34.4306 7.7072 34.4307 17.2148C34.4307 26.7225 26.7226 34.4297 17.2148 34.4297C7.70731 34.4295 0 26.7224 0 17.2148C1.415e-05 7.70734 7.70732 0.000221635 17.2148 0ZM11.1143 9.24512V25.1914H24.3428L16.4297 17.2783H20.6279C22.8464 17.2783 24.6445 15.4802 24.6445 13.2617C24.6444 11.0434 22.8463 9.24512 20.6279 9.24512H11.1143Z" fill="url(#ruut-badge-disc)"/></svg>
    SVG

    # Always a light chip: it sits on pages of any colour, where a fixed surface with its own
    # hairline and shadow reads well on both. `all: initial` keeps the page's CSS out of it.
    BADGE_CSS = <<~CSS.delete("\n").freeze
      .ink-convert-branding{all:initial;position:fixed;right:max(16px,env(safe-area-inset-right));bottom:max(16px,env(safe-area-inset-bottom));z-index:2147483000}
      .ink-convert-branding style{display:none}
      .ink-convert-branding a{all:initial;box-sizing:border-box;display:flex;align-items:center;gap:7px;height:34px;padding:0 13px 0 9px;border-radius:11px;background:#fff;cursor:pointer;
      box-shadow:0 0 0 1px rgba(17,17,20,.08),0 1px 2px rgba(17,17,20,.06),0 8px 24px -6px rgba(17,17,20,.18);transition:transform .2s cubic-bezier(.2,.8,.2,1),box-shadow .2s ease}
      .ink-convert-branding svg{all:initial;display:block;flex:none;width:17px;height:17.5px}
      .ink-convert-branding span,.ink-convert-branding b{all:unset;font:500 12.5px/1 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:-.005em;color:#62636c;white-space:nowrap;-webkit-font-smoothing:antialiased}
      .ink-convert-branding b{font-weight:650;color:#111114}
      .ink-convert-branding a:focus-visible{outline:2px solid #8932f7;outline-offset:3px}
      @media (hover:hover){.ink-convert-branding a:hover{transform:translateY(-1px);box-shadow:0 0 0 1px rgba(137,50,247,.28),0 2px 4px rgba(17,17,20,.06),0 12px 28px -6px rgba(137,50,247,.28)}}
      @media (prefers-reduced-motion:reduce){.ink-convert-branding a{transition:none}.ink-convert-branding a:hover{transform:none}}
      @media print{.ink-convert-branding{display:none}}
    CSS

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
        <div data-convert-branding class="ink-convert-branding">
          <style>#{BADGE_CSS}</style>
          <a href="#{escaped_target}" target="_blank" rel="noopener noreferrer">#{RUUT_MARK}<span>Made with <b>Ruut</b></span></a>
        </div>
      HTML
    end
  end
end
