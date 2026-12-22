require "rails_helper"

RSpec.describe PageBuilder::ErbToTokens do
  def convert(text)
    described_class.convert(text)
  end

  describe ".convert" do
    it "round-trips every ErbConverter output form back to Inkwell tokens" do
      legacy_html = <<~HTML.strip
        <h1><%= Current.site.name %></h1>
        <p><%= @page.title %> <%= @page.slug %> <%= @page.url %></p>
        <p><%= Current.site.tagline %> <%= @post.title %></p>
        <p><%= post.excerpt %> <%= product.price %></p>
        <%= render_block_content(@page) %>
        <% Current.site.posts.published.limit(3).each do |post| %>
          <h2><%= post.title %></h2>
        <% end %>
        <% Current.site.posts.published.each do |post| %>
          <span><%= post.slug %></span>
        <% end %>
        <% Current.site.pages.published.limit(5).each do |page| %>
          <a href="<%= page.url %>"><%= page.title %></a>
        <% end %>
        <% @posts.limit(9).each do |post| %>
          <em><%= post.title %></em>
        <% end %>
        <%= render_block_content(@post) %>
      HTML

      expected = <<~HTML.strip
        <h1>{{ site.name }}</h1>
        <p>{{ page.title }} {{ page.slug }} {{ page.url }}</p>
        <p>{{ site.tagline }} {{ page.title }}</p>
        <p>{{ post.excerpt }} {{ product.price }}</p>
        {{ blocks }}
        {{ loop posts:3 }}
          <h2>{{ post.title }}</h2>
        {{ /loop }}
        {{ loop posts }}
          <span>{{ post.slug }}</span>
        {{ /loop }}
        {{ loop pages:5 }}
          <a href="{{ page.url }}">{{ page.title }}</a>
        {{ /loop }}
        {{ loop author_posts:9 }}
          <em>{{ post.title }}</em>
        {{ /loop }}
        {{ blocks }}
      HTML

      converted, unmatched = convert(legacy_html)

      expect(converted).to eq(expected)
      expect(unmatched).to be(false)
      expect(convert(converted).first).to eq(converted)
    end

    it "converts plugin loop scopes registered through the legacy hook shape" do
      Inkwell::Hooks.on_filter(:builder_loop_sources, source: "commerce") do |loops|
        loops.merge("products" => { "label" => "Products", "var" => "product", "scope" => "Current.site.products.published" })
      end

      converted, unmatched = convert(
        "<% Current.site.products.published.limit(3).each do |product| %><h2><%= product.title %></h2><% end %>"
      )

      expect(converted).to eq("{{ loop products:3 }}<h2>{{ product.title }}</h2>{{ /loop }}")
      expect(unmatched).to be(false)
    ensure
      Inkwell::Hooks.remove_source!("commerce")
    end

    it "leaves unmatched ERB as text and reports it" do
      legacy = "<p><%= Current.site.name %></p><p><%= system(\"id\") %></p>"

      converted, unmatched = convert(legacy)

      expect(converted).to include("<p>{{ site.name }}</p>")
      expect(converted).to include("<p><%= system(\"id\") %></p>")
      expect(unmatched).to be(true)
    end

    it "does not half-convert loops when end tags are unbalanced" do
      legacy = "<% Current.site.posts.published.each do |post| %><% if post.published? %><% end %><% end %>"

      converted, unmatched = convert(legacy)

      expect(converted).to eq(legacy)
      expect(unmatched).to be(true)
    end
  end

  describe ".migrate!" do
    let(:site) { Site.create!(name: "Migration Site", domain: "migrate.test") }
    let(:role) { Role.create!(name: "admin") }
    let(:user) { User.create!(name: "Ada", email: "migrate@example.com", password: "password123", site: site, role: role) }

    def page_builder_block(html:, custom_css: "", custom_js: "")
      {
        "type" => "page_builder",
        "data" => {
          "html" => html,
          "custom_css" => custom_css,
          "custom_js" => custom_js,
          "store" => { "version" => 2, "type" => "page", "settings" => {}, "children" => [] }
        }
      }
    end

    it "dry-runs by default, converts records when applied, and is idempotent" do
      page = site.pages.create!(
        title: "Legacy page", slug: "legacy-page", status: "published", template: "default", author: user,
        content: [ page_builder_block(
          html: "<h1><%= @page.title %></h1><%= render_block_content(@page) %>",
          custom_css: ".x::after { content: \"<%= Current.site.name %>\"; }",
          custom_js: "console.log('<%= Current.site.url %>');"
        ) ],
        draft_content: [ page_builder_block(html: "<% Current.site.posts.published.limit(2).each do |post| %>{{ post.title }}<% end %>") ]
      )
      post = site.posts.create!(
        title: "Legacy post", slug: "legacy-post", status: "published", author: user,
        content: [ page_builder_block(html: "<% Current.site.pages.published.each do |page| %><%= page.title %><% end %>") ]
      )
      unmatched_page = site.pages.create!(
        title: "Unmatched page", slug: "unmatched-page", status: "published", template: "default", author: user,
        content: [ page_builder_block(html: "<p><%= system(\"id\") %></p>") ]
      )

      dry_run = described_class.migrate!(apply: false)

      expect(dry_run[:dry_run]).to be(true)
      expect(dry_run[:changes]).to include(
        hash_including("type" => "Page", "id" => page.id, "field" => "content"),
        hash_including("type" => "Page", "id" => page.id, "field" => "draft_content"),
        hash_including("type" => "Post", "id" => post.id, "field" => "content")
      )
      expect(dry_run[:unmatched]).to include(hash_including("type" => "Page", "id" => unmatched_page.id, "field" => "content"))
      expect(page.reload.content.first.dig("data", "html")).to include("<%= @page.title %>")

      applied = described_class.migrate!(apply: true)

      expect(applied[:changes]).to eq(dry_run[:changes])
      page.reload
      expect(page.content.first.dig("data", "html")).to eq("<h1>{{ page.title }}</h1>{{ blocks }}")
      expect(page.content.first.dig("data", "custom_css")).to eq(".x::after { content: \"{{ site.name }}\"; }")
      expect(page.content.first.dig("data", "custom_js")).to eq("console.log('{{ site.url }}');")
      expect(page.draft_content.first.dig("data", "html")).to eq("{{ loop posts:2 }}{{ post.title }}{{ /loop }}")
      expect(post.reload.content.first.dig("data", "html")).to eq("{{ loop pages }}{{ page.title }}{{ /loop }}")
      expect(unmatched_page.reload.content.first.dig("data", "html")).to eq("<p><%= system(\"id\") %></p>")

      again = described_class.migrate!(apply: true)

      expect(again[:changes]).to be_empty
      expect(again[:changed]).to eq(0)
      expect(again[:unmatched]).to include(hash_including("type" => "Page", "id" => unmatched_page.id))
    end

    it "converts builder workspace custom code and theme overrides" do
      page = site.pages.create!(title: "Workspace page", slug: "workspace-page", status: "published", template: "default", author: user)
      workspace = PageBuilder::Workspace.create!(
        site: site, record_type: "Page", record_id: page.id,
        document: {
          "nodes" => {}, "roots" => [], "settings" => {},
          "customCss" => ".x { color: red; } /* <%= Current.site.name %> */",
          "customJs" => "window.name = '<%= Current.site.name %>';"
        }
      )
      part = ThemePartOverride.create!(
        site: site, theme_release_id: "standard", part_key: "header",
        body: "<header><%= Current.site.name %></header>"
      )
      region = ThemeRegionOverride.create!(
        site: site, theme_release_id: "standard", region_key: "homepage_hero",
        data: { "html" => "<h1><%= Current.site.tagline %></h1>", "settings" => { "label" => "Hero" } }
      )

      described_class.migrate!(apply: true)

      expect(workspace.reload.document["customCss"]).to eq(".x { color: red; } /* {{ site.name }} */")
      expect(workspace.document["customJs"]).to eq("window.name = '{{ site.name }}';")
      expect(part.reload.body).to eq("<header>{{ site.name }}</header>")
      expect(region.reload.data).to eq("html" => "<h1>{{ site.tagline }}</h1>", "settings" => { "label" => "Hero" })
    end
  end
end
