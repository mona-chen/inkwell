# frozen_string_literal: true

module Convert
  # Minimal self-contained HTML pages for unavailable/deleted/suspended sites and SSO
  # failures. They intentionally do not depend on the theme so they render even when a
  # site cannot be served.
  module StatusPage
    module_function

    def html(link_status:, public:, return_url: nil)
      title, message = copy_for(link_status, public: public)
      page(title: title, message: message, return_url: return_url)
    end

    def sso_failure(return_url: nil)
      page(
        title: "Sign-in failed",
        message: "This sign-in link is invalid, expired, or has already been used.",
        return_url: return_url
      )
    end

    def page(title:, message:, return_url: nil)
      target = return_url.to_s.presence || Convert::Config.convert_url.presence || "https://ruut.chat"
      escaped_title = ERB::Util.html_escape(title)
      escaped_message = ERB::Util.html_escape(message)
      escaped_target = ERB::Util.html_escape(target)
      <<~HTML
        <!doctype html>
        <html lang="en">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <title>#{escaped_title}</title>
        </head>
        <body style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f8fafc;color:#0f172a">
          <main style="max-width:32rem;padding:2rem;text-align:center">
            <h1 style="font-size:1.5rem;margin:0 0 .75rem">#{escaped_title}</h1>
            <p style="margin:0 0 1.25rem;color:#475569;line-height:1.5">#{escaped_message}</p>
            <a href="#{escaped_target}" style="color:#0f172a;font-weight:600">Return to Convert</a>
          </main>
        </body>
        </html>
      HTML
    end

    def copy_for(link_status, public:)
      case link_status.to_s
      when "suspended"
        if public
          [ "Site unavailable", "This site is currently suspended." ]
        else
          [ "Site suspended", "This site is suspended, so admin access is disabled. Reactivate it in Convert to continue." ]
        end
      when "deleted"
        [ "Site unavailable", "This site is no longer available." ]
      else
        [ "Site unavailable", "This site is temporarily unavailable. Please try again later." ]
      end
    end
  end
end
