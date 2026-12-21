require "rails_helper"

RSpec.describe PageBuilder::ContentRenderer do
  let(:site) { Site.create!(name: "Liquid Site", domain: "liquid.test") }
  let(:role) { Role.create!(name: "admin") }
  let(:author) do
    User.create!(name: "Ada Lovelace", email: "ada-liquid@example.com", password: "password123",
                 site: site, role: role, bio: "Mathematician")
  end
  let!(:post) do
    site.posts.create!(title: "First Post", slug: "first-post", status: "published",
                       published_at: Time.utc(2026, 1, 2, 3, 4, 5), excerpt: "Excerpt here", author: author)
  end
  let!(:page) do
    site.pages.create!(title: "Liquid Page", slug: "liquid-page", status: "published",
                       template: "default", author: author)
  end

  before do
    site.set_setting!("tagline", "Tagline here")
  end

  def render(content, **options)
    described_class.render(content, **options)
  end

  def view_context_for
    controller = ApplicationController.new
    controller.request = ActionDispatch::TestRequest.create
    controller.response = ActionDispatch::TestResponse.new
    controller.view_context
  end

  describe "field tokens" do
    it "resolves site fields through an allow-listed drop" do
      output = render("{{ site.name }}|{{ site.tagline }}|{{ site.domain }}|{{ site.url }}", record: page)

      expect(output).to include("Liquid Site")
      expect(output).to include("Tagline here")
      expect(output).to include("liquid.test")
      expect(output).to include(site.url)
    end

    it "resolves page fields for the current item (page or post)" do
      page_output = render("{{ page.title }}|{{ page.slug }}|{{ page.url }}", record: page)
      expect(page_output).to eq("Liquid Page|liquid-page|/pages/liquid-page")

      post_output = render("{{ page.title }}|{{ page.slug }}|{{ page.url }}", record: post)
      expect(post_output).to eq("First Post|first-post|/posts/first-post")
    end

    it "resolves post and nested author fields from the post local" do
      output = render(
        "{{ post.title }}|{{ post.slug }}|{{ post.excerpt }}|{{ post.published_at }}|" \
        "{{ post.author.name }}|{{ post.featured_image_url }}|{{ post.url }}",
        record: page, locals: { post: post }
      )

      expect(output).to include("First Post|first-post|Excerpt here|")
      expect(output).to include("2026-01-02")
      expect(output).to include("|Ada Lovelace||/posts/first-post")
    end

    it "resolves author fields from locals or from the current item's author" do
      expect(render("{{ author.name }}|{{ author.bio }}", record: page)).to eq("Ada Lovelace|Mathematician")
      expect(render("{{ author.name }}", record: page, locals: { author: author })).to eq("Ada Lovelace")
    end

    it "renders unknown variables empty" do
      expect(render("before{{ unknown.thing }}after", record: page)).to eq("beforeafter")
    end

    it "does not expose non-allow-listed model methods or associations" do
      expect(render("{{ page.destroy }}", record: page)).to eq("")
      expect(Page.exists?(page.id)).to be(true)
      expect(render("{{ page.class }}", record: page)).to eq("")
      expect(render("{{ page.attributes }}", record: page)).to eq("")
      expect(render("{{ site.users }}", record: page)).to eq("")
      expect(render("{{ site.destroy }}", record: page)).to eq("")
      expect(Site.exists?(site.id)).to be(true)
    end
  end

  describe "loops" do
    it "renders the posts loop with the requested limit" do
      site.posts.create!(title: "Second Post", slug: "second-post", status: "published",
                         published_at: Time.utc(2026, 2, 1), author: author)

      output = render("{{ loop posts:1 }}<h2>{{ post.title }}</h2>{{ /loop }}", record: page)

      expect(output).to include("Second Post")
      expect(output).not_to include("First Post")
    end

    it "renders the pages loop" do
      output = render("{{ loop pages:5 }}[{{ page.title }}]{{ /loop }}", record: post)

      expect(output).to include("[Liquid Page]")
    end

    it "renders author_posts scoped to the current author's published posts" do
      other = User.create!(name: "Other Author", email: "other-liquid@example.com", password: "password123",
                           site: site, role: role)
      site.posts.create!(title: "Other Post", slug: "other-post", status: "published",
                         published_at: 1.hour.ago, author: other)
      site.posts.create!(title: "Draft Post", slug: "draft-post", status: "draft", author: author)

      output = render("{{ loop author_posts:9 }}[{{ post.title }}]{{ /loop }}", record: page, locals: { author: author })

      expect(output).to include("[First Post]")
      expect(output).not_to include("Other Post")
      expect(output).not_to include("Draft Post")
    end

    it "keeps unknown loop tokens as inert text" do
      content = "{{ loop nope:3 }}x{{ /loop }}"
      expect(render(content, record: page)).to eq(content)
    end

    it "never evaluates string scopes from the loop registry" do
      marker = Rails.root.join("tmp", "inkwell_liquid_scope_#{SecureRandom.hex(4)}.txt")
      Inkwell::Hooks.on_filter(:builder_loop_sources, source: "evil") do |loops|
        loops.merge("evil" => { "label" => "Evil", "var" => "post", "scope" => "system('touch #{marker}')" })
      end

      expect(render("{{ loop evil:1 }}x{{ /loop }}", record: page)).to eq("")
      expect(File.exist?(marker)).to be(false)
    ensure
      Inkwell::Hooks.remove_source!("evil")
      FileUtils.rm_f(marker) if marker
    end

    it "caps absurd loop limits" do
      output = render("{{ loop posts:100000 }}{{ post.title }}{{ /loop }}", record: page)
      expect(output).to eq("First Post")
    end
  end

  describe "{{ blocks }}" do
    it "renders the record's non-builder blocks via BlockRenderer and excludes page_builder" do
      page.update!(content: [
        { "type" => "heading", "data" => { "level" => 2, "text" => "Rendered heading" } },
        { "type" => "page_builder", "data" => { "html" => "<p>{{ blocks }}</p>" } }
      ])

      output = render("<section>{{ blocks }}</section>", record: page, view_context: view_context_for)

      expect(output).to include("<section>")
      expect(output).to include("Rendered heading")
      expect(output).not_to include("<p>{{ blocks }}</p>")
    end
  end

  describe "sandboxing" do
    it "renders literal ERB tags as inert text and executes nothing" do
      marker = Rails.root.join("tmp", "inkwell_liquid_erb_#{SecureRandom.hex(4)}.txt")
      content = %q(<p><%= `id` %></p>) + %Q(<p><%= system("touch #{marker}") %></p>)

      output = render(content, record: page)

      expect(output).to include("<%= `id` %>")
      expect(output).to include(%(<%= system("touch #{marker}") %>))
      expect(File.exist?(marker)).to be(false)
    ensure
      FileUtils.rm_f(marker) if marker
    end

    it "escapes out of Liquid loops only as text, never as Ruby" do
      content = "{{ loop posts:1 }}<%= `id` %>{{ /loop }}"
      output = render(content, record: page)
      expect(output).to eq("<%= `id` %>")
    end

    it "rejects dangerous Liquid tags such as include" do
      content = "{% include '/etc/passwd' %}"
      allow(Rails.logger).to receive(:warn)
      expect(render(content, record: page)).to eq(content)
    end

    it "logs and returns raw content when Liquid fails" do
      content = "<div>{% if %}{{ site.name }}</div>"
      expect(Rails.logger).to receive(:warn).with(/ContentRenderer/)
      expect(render(content, record: page)).to eq(content)
    end
  end
end
