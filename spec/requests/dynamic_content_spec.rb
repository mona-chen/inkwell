require "rails_helper"

RSpec.describe "Dynamic content in builder pages", type: :request do
  let(:site) { Site.create!(name: "Dyn Site", domain: "dyn.test", active_theme: "default") }
  let(:role) { Role.create!(name: "admin") }
  let(:user) { User.create!(name: "Ada", email: "dyn@example.com", password: "password123", site: site, role: role) }

  it "resolves field and loop tokens to real content" do
    site.posts.create!(title: "First Post", slug: "first-post", status: "published", published_at: 1.minute.ago, author: user)
    site.posts.create!(title: "Second Post", slug: "second-post", status: "published", published_at: 1.minute.ago, author: user)

    page = site.pages.create!(title: "Blog", slug: "blog", status: "published", template: "default", author: user)
    raw_html = "<h1>{{ site.name }}</h1>{{ loop posts:2 }}<article><h2>{{ post.title }}</h2></article>{{ /loop }}"
    page.update!(content: [ {
      "type" => "page_builder",
      "data" => {
        "html" => raw_html,
        "store" => { "version" => 2, "type" => "page", "settings" => { "title" => "Blog" }, "children" => [] }
      }
    } ])

    get "/pages/blog"

    expect(response).to have_http_status(:ok)
    expect(response.body).to include("Dyn Site")
    expect(response.body).to include("First Post")
    expect(response.body).to include("Second Post")
  end

  it "renders literal ERB as inert text and resolves tokens through Liquid" do
    marker = Rails.root.join("tmp", "inkwell_liquid_erb_escape_#{SecureRandom.hex(4)}.txt")
    site.posts.create!(title: "First Post", slug: "first-post", status: "published", published_at: 1.minute.ago, author: user)
    page = site.pages.create!(title: "Blog", slug: "blog", status: "published", template: "default", author: user)
    html = %Q(<h1>{{ site.name }}</h1><p><%= `id` %></p><p><%= system("touch #{marker}") %></p>)
    page.update!(content: [ { "type" => "page_builder", "data" => { "html" => html } } ])

    get "/pages/blog"

    expect(response).to have_http_status(:ok)
    expect(response.body).to include("Dyn Site")
    expect(response.body).to include("<%= `id` %>")
    expect(response.body).to include("system(")
    expect(File.exist?(marker)).to be(false)
  ensure
    FileUtils.rm_f(marker) if marker
  end

  it "resolves tokens in builder custom CSS and JS while keeping the builder wrapper" do
    page = site.pages.create!(title: "Styled", slug: "styled", status: "published", template: "default", author: user)
    page.update!(content: [ {
      "type" => "page_builder",
      "data" => {
        "html" => "<main><h1>{{ site.name }}</h1></main>",
        "custom_css" => ".brand::after { content: \"{{ page.title }}\"; }",
        "custom_js" => "window.__site = '{{ site.name }}';",
        "store" => { "version" => 2, "type" => "page", "settings" => {}, "children" => [] }
      }
    } ])

    get "/pages/styled"

    expect(response).to have_http_status(:ok)
    expect(response.body).to include('href="/page_builder_theme/ink-design-kit.css"')
    expect(response.body).to include(".brand::after { content: \"Styled\"; }")
    expect(response.body).to include("window.__site = 'Dyn Site';")
    expect(response.body).to include("<h1>Dyn Site</h1>")
  end

  it "exposes a data source catalog to the builder" do
    catalog = PageBuilder::DataSources.catalog
    expect(catalog["sources"]).to include("site", "post", "page")
    expect(catalog["loops"]).to include("posts")
  end

  it "provides the model methods the catalog references" do
    post = site.posts.create!(title: "T", slug: "t", status: "published", author: user)
    page = site.pages.create!(title: "P", slug: "p", author: user)

    expect(site.url).to end_with(site.public_host)
    expect(post.url).to eq("/posts/t")
    expect(page.url).to eq("/pages/p")
    expect(post.featured_image_url).to be_nil.or be_a(String)
  end
end
