module Funnels
  # Public HTML post-processor. On a page that is a step of a live funnel it adds the step's
  # identity and the next step's address, plus a small script that:
  #   - records the visit (once per visitor per step),
  #   - sends the visitor to the next step after a Convert form on the page is submitted,
  #   - turns links to "#funnel-next" into links to the next step.
  module PublicDocument
    module_function

    def applies?(site)
      site.present? && Funnels::Funnel.live.where(site_id: site.id).exists?
    end

    def apply!(document, site:, controller: nil)
      page = controller&.instance_variable_get(:@page)
      return document unless page.is_a?(::Page) && page.site_id == site&.id

      step = Funnels::Step.includes(:funnel).find_by(page_id: page.id)
      return document unless step&.funnel&.live?

      body = document.at_css("body")
      return document unless body

      following = step.funnel.next_step(step)
      config = {
        stepId: step.id,
        funnelId: step.funnel_id,
        position: step.position,
        next: following && following.page.status == "published" ? following.page.url : nil,
        track: "/plugins/funnels/track"
      }
      nonce = controller.respond_to?(:content_security_policy_nonce) ? controller.content_security_policy_nonce : nil
      body["data-funnel-step"] = step.id.to_s
      body.add_child(Nokogiri::HTML5.fragment(script_tag(config, nonce)))
      document
    end

    def script_tag(config, nonce)
      attrs = nonce.present? ? %( nonce="#{ERB::Util.html_escape(nonce)}") : ""
      %(<script data-funnel-script#{attrs}>window.inkFunnel=#{config.to_json.gsub("</", "<\\/")};#{SCRIPT}</script>)
    end

    SCRIPT = <<~JS.freeze
      (function () {
        var f = window.inkFunnel; if (!f || f.started) { return; } f.started = true;
        function cookie(name) { var m = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)")); return m ? decodeURIComponent(m[1]) : ""; }
        var token = cookie("ink_vt");
        if (!/^[0-9a-f]{32}$/.test(token)) {
          var bytes = new Uint8Array(16); (window.crypto || {}).getRandomValues ? window.crypto.getRandomValues(bytes) : bytes.forEach(function (_, i) { bytes[i] = Math.floor(Math.random() * 256); });
          token = Array.prototype.map.call(bytes, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
          document.cookie = "ink_vt=" + token + "; Path=/; Max-Age=31536000; SameSite=Lax";
        }
        function send(converted) {
          var body = JSON.stringify({ step_id: f.stepId, converted: !!converted });
          try {
            if (navigator.sendBeacon && navigator.sendBeacon(f.track, new Blob([body], { type: "application/json" }))) { return; }
            fetch(f.track, { method: "POST", credentials: "same-origin", keepalive: true, headers: { "Content-Type": "application/json" }, body: body });
          } catch (e) {}
        }
        function goNext() { if (f.next) { window.location.assign(f.next + window.location.search); } }
        send(false);
        document.addEventListener("convert:form-submitted", function (event) {
          send(true);
          if (f.next) { if (event.cancelable) { event.preventDefault(); } setTimeout(goNext, 60); }
        });
        document.addEventListener("click", function (event) {
          var link = event.target.closest && event.target.closest('a[href="#funnel-next"]');
          if (!link) { return; }
          event.preventDefault(); send(true); setTimeout(goNext, 60);
        });
      })();
    JS
  end
end
