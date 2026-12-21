module PageBuilder
  # Server-owned catalog of the dynamic values a builder element can bind to. The builder
  # reads this (embedded as JSON in the editor page) to render its data-source picker, and
  # the server resolves the same paths when the page is published.
  #
  # Plugins extend the registry by filtering:
  #   :builder_data_sources  — merge new sources, e.g. { "product" => { "label" => "Product", "fields" => {...}, "plugin" => "commerce" } }
  #   :builder_loop_sources  — merge new loop sources, e.g. { "products" => { "label" => "Products", "var" => "product", "resolver" => ->(ctx) { ... }, "plugin" => "commerce" } }
  #   :builder_sample_data   — merge preview values used on the canvas
  #
  # Paths use `{{ source.field }}` token syntax and are rendered by
  # PageBuilder::ContentRenderer through Liquid — never evaluated as Ruby. Only fields that
  # exist as real model methods should be listed, and every field must be a safe, read-only
  # value (no destructive or association methods).
  module DataSources
    SOURCES = {
      "site" => {
        "label" => "Site",
        "fields" => {
          "name" => "Site name",
          "tagline" => "Tagline",
          "domain" => "Domain",
          "url" => "Site URL"
        }
      },
      "page" => {
        "label" => "Current item (page or post)",
        "fields" => {
          "title" => "Title",
          "slug" => "Slug",
          "url" => "URL"
        }
      },
      "post" => {
        "label" => "Post (template or loop)",
        "fields" => {
          "title" => "Title",
          "slug" => "Slug",
          "excerpt" => "Excerpt",
          "published_at" => "Published date",
          "author.name" => "Author name",
          "featured_image_url" => "Featured image URL",
          "url" => "URL"
        }
      },
      "author" => {
        "label" => "Author",
        "fields" => {
          "name" => "Name",
          "bio" => "Bio"
        }
      }
    }.freeze

    # Each core loop names a pre-defined resolver in LOOP_RESOLVERS by symbol — never a
    # string of Ruby code. Plugin loops supply a callable under "resolver" via the
    # :builder_loop_sources filter (receives a PageBuilder::ContentRenderer context).
    LOOP_SOURCES = {
      "author_posts" => { "label" => "Current author's posts (profile template)", "var" => "post", "resolver" => :author_posts },
      "posts" => { "label" => "Posts", "var" => "post", "resolver" => :site_posts },
      "pages" => { "label" => "Pages", "var" => "page", "resolver" => :site_pages }
    }.freeze

    LOOP_RESOLVERS = {
      author_posts: ->(context) { context.posts_for_author },
      site_posts: ->(context) { context.site ? context.site.posts.published.recent.to_a : [] },
      site_pages: ->(context) { context.site ? context.site.pages.published.ordered.to_a : [] }
    }.freeze

    # Keys that are server-side only and must never be serialized into the editor payload.
    INTERNAL_LOOP_KEYS = %w[resolver legacy_scope scope].freeze
    INTERNAL_SOURCE_KEYS = %w[resolver].freeze

    def self.sources
      Inkwell::Hooks.filter(:builder_data_sources, SOURCES.deep_dup)
    end

    def self.loop_sources
      Inkwell::Hooks.filter(:builder_loop_sources, LOOP_SOURCES.deep_dup)
    end

    def self.catalog
      source_catalog = sources.transform_values do |definition|
        definition.is_a?(Hash) ? definition.reject { |key, _| INTERNAL_SOURCE_KEYS.include?(key.to_s) } : definition
      end
      loops = loop_sources.transform_values do |definition|
        definition.reject { |key, _| INTERNAL_LOOP_KEYS.include?(key.to_s) }
      end
      { "sources" => source_catalog, "loops" => loops }
    end

    def self.as_json
      catalog.to_json
    end

    # Sample values used to preview bindings on the builder canvas. Never published — the
    # stored design keeps the `{{ source.field }}` tokens. Plugins can add their own keys.
    def self.sample_data(site)
      return {} unless site

      post = site.posts.published.recent.first || site.posts.first
      page = site.pages.first
      author = post&.author || site.users.first

      base = {
        "author" => author ? { "name" => author.name, "bio" => author.bio.to_s } : {},
        "site" => {
          "name" => site.name,
          "tagline" => site.setting("tagline").to_s,
          "domain" => site.domain,
          "url" => site.url
        },
        "page" => page ? { "title" => page.title, "slug" => page.slug, "url" => page.url } : {},
        "post" => post ? {
          "title" => post.title,
          "slug" => post.slug,
          "excerpt" => post.excerpt.to_s,
          "published_at" => post.published_at&.to_date&.to_s,
          "author" => { "name" => post.author&.name.to_s, "bio" => post.author&.bio.to_s },
          "featured_image_url" => post.featured_image_url.to_s,
          "url" => post.url
        } : {}
      }

      Inkwell::Hooks.filter(:builder_sample_data, base, site: site)
    end
  end
end
