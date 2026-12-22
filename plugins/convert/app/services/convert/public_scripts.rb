# frozen_string_literal: true

module Convert
  # Client-side snippets injected on linked sites. No secrets: the visitor script only
  # manages the first-party visitor cookie, marks submitted forms, and posts page_viewed
  # beacons when ink_vid=1.
  module PublicScripts
    VISITOR_SCRIPT = <<~JS.freeze
      (function () {
        if (window.__inkConvertVisitorLoaded) { return; }
        // Builder previews and admin thumbnails are not visits.
        if (window.location.pathname.indexOf("/builder/") === 0) { return; }
        window.__inkConvertVisitorLoaded = true;
        function readCookie(name) {
          var match = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
          return match ? decodeURIComponent(match[1]) : "";
        }
        function writeCookie(name, value) {
          document.cookie = name + "=" + encodeURIComponent(value) + "; Path=/; Max-Age=31536000; SameSite=Lax";
        }
        var token = readCookie("ink_vt");
        if (!/^[0-9a-f]{32}$/i.test(token)) {
          var bytes = new Uint8Array(16);
          if (window.crypto && window.crypto.getRandomValues) { window.crypto.getRandomValues(bytes); }
          else { for (var i = 0; i < 16; i++) { bytes[i] = Math.floor(Math.random() * 256); } }
          token = Array.prototype.map.call(bytes, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
          writeCookie("ink_vt", token);
        }
        document.addEventListener("convert:form-submitted", function () {
          writeCookie("ink_vid", "1");
        });
        if (!/(?:^|; )ink_vid=1(?:;|$)/.test(document.cookie)) { return; }
        function queryParams() {
          var result = {};
          try {
            var params = new URLSearchParams(window.location.search);
            ["source", "medium", "campaign", "term", "content"].forEach(function (key) {
              var value = params.get("utm_" + key);
              if (value) { result[key] = value; }
            });
          } catch (error) {}
          return result;
        }
        var body = document.body || {};
        var payload = {
          event: "page_viewed",
          page_id: body.dataset && body.dataset.convertPageId ? Number(body.dataset.convertPageId) : null,
          page_title: (body.dataset && body.dataset.convertPageTitle) || document.title || "",
          url: window.location.href,
          referrer: document.referrer || "",
          utm: queryParams()
        };
        try {
          if (navigator.sendBeacon) {
            navigator.sendBeacon("/convert/events", new Blob([JSON.stringify(payload)], { type: "application/json" }));
          } else if (window.fetch) {
            window.fetch("/convert/events", { method: "POST", credentials: "same-origin", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
          }
        } catch (error) {}
      })();
    JS

    module_function

    def visitor_script
      %(<script data-convert-visitor>#{VISITOR_SCRIPT}</script>)
    end

    def form_script_tag(convert_url)
      src = "#{convert_url.to_s.delete_suffix('/')}/forms/embed.js"
      %(<script src="#{ERB::Util.html_escape(src)}" async data-convert-form-script></script>)
    end
  end
end
