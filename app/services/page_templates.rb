# frozen_string_literal: true

# Finished designs offered on "New page" and used for the steps of a new funnel. Each is a page
# exported from the Builder (plugins/page_builder/page_templates, written by that plugin's
# scripts/build-templates.mjs), so a page made from one is designed before anyone opens it.
#
# Designs that collect sign-ups come in two forms: with a form for sites that have one to use, and
# "plain", where a button takes its place.
class PageTemplates
  Template = Struct.new(:key, :label, :description, :group, :collects, keyword_init: true) do
    def preview = "/page_template_previews/#{key}.webp"
  end

  ROOT = Rails.root.join("plugins/page_builder/page_templates")
  # Buttons that lead to the next page of a set point here until the page joins a funnel.
  NEXT_LINK = "#next"

  ALL = [
    { key: "guide", label: "Free guide", description: "Give away a guide or checklist in return for an email.", group: "main", collects: true },
    { key: "low-light", label: "Product", description: "Sell one product, with ingredients, offers and questions.", group: "main" },
    { key: "ten-talks", label: "Event", description: "Fill the seats: tickets, running order and practical details.", group: "main", collects: true },
    { key: "northline", label: "Consulting", description: "Explain how you work, what it costs and how to book a call.", group: "main", collects: true },
    { key: "guide-thanks", label: "Guide thank you", description: "Tells people to check their inbox.", group: "follow_up" },
    { key: "ten-talks-thanks", label: "Event confirmation", description: "Confirms the seat and what to bring.", group: "follow_up" },
    { key: "low-light-checkout", label: "Order summary", description: "Sums up the order before your payment link.", group: "follow_up" },
    { key: "low-light-thanks", label: "Order thank you", description: "Says the order is in and what happens next.", group: "follow_up" }
  ].map { |attributes| Template.new(**attributes).freeze }.freeze

  def self.all = PageStarters.available? ? ALL : []

  def self.find(key) = all.find { |template| template.key == key.to_s }

  # The content of a new page made from `template`. `next_url` is where its "next" buttons lead.
  def self.blocks(template, site:, title:, next_url: nil)
    data = JSON.parse(source(template, site).read)
    data["html"] = data["html"].gsub(%(href="#{NEXT_LINK}"), %(href="#{ERB::Util.html_escape(next_url.presence || "#")}"))
    data["store"] = relink(data["store"], next_url.presence || "#")
    data["store"]["settings"]["title"] = title
    [ { "type" => "page_builder", "data" => data } ]
  end

  def self.source(template, site)
    plain = template.collects && !PageStarters.collects_signups?(site)
    ROOT.join("#{template.key}#{".plain" if plain}.json")
  end
  private_class_method :source

  def self.relink(value, url)
    case value
    when Hash then value.to_h { |key, item| [ key, key == "url" && item == NEXT_LINK ? url : relink(item, url) ] }
    when Array then value.map { |item| relink(item, url) }
    else value
    end
  end
  private_class_method :relink
end
