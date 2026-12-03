xml.instruct! :xml, version: "1.0", encoding: "UTF-8"
xml.urlset xmlns: "http://www.sitemaps.org/schemas/sitemap/0.9" do
  xml.url do
    xml.loc root_url
    xml.changefreq "daily"
    xml.priority "1.0"
  end

  xml.url do
    xml.loc posts_url
    xml.changefreq "daily"
    xml.priority "0.8"
  end

  @posts.each do |post|
    # post.url is the theme's canonical URL for the post (/blog/:slug). post_url(post)
    # is the Rails route (/posts/:slug). Emitting one and declaring the other as
    # canonical is what kept these pages out of the index.
    xml.url do
      xml.loc "#{request.base_url}#{post.url.presence || post_path(post)}"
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
