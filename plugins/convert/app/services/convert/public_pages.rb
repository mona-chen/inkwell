# frozen_string_literal: true

module Convert
  # Self-contained public pages for Convert sites, used where the default theme would present
  # a landing-page customer's site as a blog: the homepage before one is published, missing
  # pages, and addresses on the sites domain that nobody has claimed.
  module PublicPages
    STARTER_THEME = "default"

    module_function

    # HTML for the homepage of a site that has nothing to show yet, or nil to leave the
    # theme in charge (a chosen theme, or a site that really does publish posts).
    def starter_home(site)
      return unless themeless?(site)
      return if site.posts.published.exists?

      page(title: site.name, brand: brand(site), heading: "Coming soon",
           message: "We're putting the finishing touches on our website. Please check back shortly.")
    end

    def missing_page(site)
      return unless themeless?(site)

      page(title: "Page not found · #{site.name}", brand: brand(site), heading: "Page not found",
           message: "This page may have moved, or it's no longer available.",
           action: [ "Go to the homepage", "/" ])
    end

    def unclaimed(host)
      page(title: "Site not found", heading: "Site not found",
           message: "There's no website at #{host}. Check the address and try again.")
    end

    def themeless?(site)
      return false unless site.respond_to?(:convert_site_link) && site.convert_site_link&.active?

      site.active_theme.blank? || site.active_theme == STARTER_THEME
    end

    def brand(site)
      name = ERB::Util.html_escape(site.name)
      logo = site.logo_item&.url
      return %(<p class="brand">#{name}</p>) if logo.blank?

      %(<img class="logo" src="#{ERB::Util.html_escape(logo)}" alt="#{name}">)
    end

    def page(title:, heading:, message:, brand: nil, action: nil)
      link = action && %(<a href="#{ERB::Util.html_escape(action.last)}">#{ERB::Util.html_escape(action.first)}</a>)
      <<~HTML
        <!doctype html>
        <html lang="en">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <meta name="robots" content="noindex">
          <meta name="color-scheme" content="light dark">
          <title>#{ERB::Util.html_escape(title)}</title>
          <style>
            :root{--bg:#fff;--ink:#111114;--muted:#5f6068;--line:#e4e4e8}
            @media (prefers-color-scheme:dark){:root{--bg:#111114;--ink:#f5f5f7;--muted:#a3a4ad;--line:#33343b}}
            *{box-sizing:border-box}
            body{margin:0;min-height:100vh;min-height:100svh;display:grid;place-items:center;padding:48px 24px 72px;background:var(--bg);color:var(--ink);font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
            main{width:100%;max-width:560px;text-align:center}
            .brand{margin:0 0 28px;font-size:17px;font-weight:600;overflow-wrap:anywhere}
            .logo{display:block;max-width:200px;max-height:64px;margin:0 auto 32px;object-fit:contain}
            h1{margin:0;font-size:clamp(36px,8vw,60px);line-height:1.05;letter-spacing:-.03em;font-weight:650;text-wrap:balance}
            main>p:not(.brand){margin:20px auto 0;max-width:42ch;color:var(--muted);font-size:17px;line-height:1.55;overflow-wrap:anywhere;text-wrap:pretty}
            main>a{display:inline-block;margin-top:32px;padding:11px 18px;border:1px solid var(--line);border-radius:10px;color:inherit;font-size:15px;font-weight:550;text-decoration:none}
            main>a:hover{border-color:currentColor}
            main>a:focus-visible{outline:2px solid currentColor;outline-offset:3px}
          </style>
        </head>
        <body>
          <main>
            #{brand}
            <h1>#{ERB::Util.html_escape(heading)}</h1>
            <p>#{ERB::Util.html_escape(message)}</p>
            #{link}
          </main>
        </body>
        </html>
      HTML
    end
  end
end
