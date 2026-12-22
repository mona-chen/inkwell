require "rails_helper"

RSpec.describe "Page transitions on published builder pages", type: :request do
  let(:role) { Role.create!(name: "admin") }
  let(:site) { Site.create!(name: "Test Site", domain: "www.example.com") }
  let(:user) { User.create!(name: "Tester", email: "tester@example.com", password: "password123", site: site, role: role) }

  def builder_page(slug, css)
    html = %(<div class="ink-canvas-root"><style id="ink-builder-v2-styles">#{css}</style><h1>#{slug}</h1></div>)
    Page.create!(title: slug.titleize, slug: slug, site: site, author: user, status: "published",
                 content: [{ "type" => "page_builder", "data" => { "html" => html, "store" => {} } }])
  end

  it "repeats the view-transition opt-in in the head when the page asked for a transition" do
    page = builder_page("moving", "@view-transition{navigation:auto}::view-transition-new(root){animation:none}")
    expect(page.view_transitions?).to be(true)

    get "/pages/moving"
    head = response.body[/<head>.*<\/head>/m]
    expect(head).to include("@view-transition{navigation:auto}")
  end

  it "leaves pages without a transition alone" do
    page = builder_page("still", ".ink-canvas-root{color:red}")
    expect(page.view_transitions?).to be(false)

    get "/pages/still"
    expect(response.body[/<head>.*<\/head>/m]).not_to include("@view-transition")
  end
end
