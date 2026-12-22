xml.instruct! :xml, version: "1.0", encoding: "UTF-8"
xml.urlset xmlns: "http://www.sitemaps.org/schemas/sitemap/0.9" do
  xml.url do
    xml.loc root_url
    xml.changefreq "daily"
    xml.priority "1.0"
  end

  # The blog index lives at the theme's own route when it declares one; /posts is a
  # redirect once a theme is active, and a sitemap should not list a redirect.
  blog_route = @theme_routes.find { |route| route.respond_to?(:route_key) && route.route_key.to_s == "blog_index" }
  xml.url do
    xml.loc blog_route ? "#{request.base_url}#{blog_route.path}" : posts_url
    xml.changefreq "daily"
    xml.priority "0.8"
  end

  @posts.each do |post|
    # Emit whatever the page declares as canonical: a per-post override when the author set
    # one, otherwise the post's own URL. Emitting the Rails route instead is what told search
    # engines two different URLs were the same article.
    canonical = post.canonical_url_override.presence || post.url.presence || post_path(post)
    xml.url do
      xml.loc canonical.to_s.start_with?("http") ? canonical : "#{request.base_url}#{canonical}"
      xml.lastmod post.updated_at.to_date.iso8601
      xml.changefreq "monthly"
      xml.priority "0.7"
    end
  end

  @theme_routes.each do |route|
    xml.url do
      xml.loc "#{request.base_url}#{route.path}"
      xml.lastmod route.updated_at.to_date.iso8601
      xml.changefreq "monthly"
      xml.priority "0.6"
    end
  end

  @pages.each do |page|
    next if page.url == "/"

    xml.url do
      xml.loc "#{request.base_url}#{page.url}"
      xml.lastmod page.updated_at.to_date.iso8601
      xml.changefreq "monthly"
      xml.priority "0.6"
    end
  end
end
