# frozen_string_literal: true

# The starting points offered on "New page". Each one names a design the Builder composes on
# first open (plugins/page_builder/app/builder/src/core/pageStarters.js holds the sections);
# `shape` draws the thumbnail. Plugins add or hide starters through the :page_starters filter.
class PageStarters
  Starter = Struct.new(:key, :label, :description, :shape, :group, keyword_init: true)

  DEFAULTS = [
    { key: "blank", label: "Blank page", description: "An empty canvas. Build it your way.", shape: %w[], group: "start" },
    { key: "landing", label: "Landing page", description: "Pitch one offer and send visitors to one action.", shape: %w[nav hero cards quote cta], group: "campaign" },
    { key: "sales", label: "Sales page", description: "Benefits, pricing and answers to common doubts.", shape: %w[nav hero cards price faq], group: "campaign" },
    { key: "event", label: "Event or webinar", description: "What it is, who it's for and how to join.", shape: %w[hero cards faq cta], group: "campaign" },
    { key: "thanks", label: "Thank you", description: "Confirm the sign-up and point to what's next.", shape: %w[center cards], group: "campaign" },
    { key: "about", label: "About", description: "Your story, your values and your team.", shape: %w[nav hero cards people], group: "site" },
    { key: "contact", label: "Contact", description: "How to reach you, plus quick answers.", shape: %w[nav center cards faq], group: "site" }
  ].freeze

  def self.all(site)
    definitions = Inkwell::Hooks.filter(:page_starters, DEFAULTS.map(&:dup), site: site)
    definitions.map { |definition| Starter.new(**definition.symbolize_keys.slice(:key, :label, :description, :shape, :group)) }
  end

  def self.find(site, key) = all(site).find { |starter| starter.key == key.to_s }

  # Whether this site has forms to put on a page (Convert adds the "lead" starter when it does).
  def self.collects_signups?(site) = find(site, "lead").present?

  # Starters are composed by the Builder, so without it "New page" stays the text editor.
  def self.available? = InstalledPlugin.exists?(slug: "page_builder", active: true)

  def self.builder_page?(page)
    page.builder_canvas?(page.editing_blocks.presence || page.content_blocks) || (page.blank_canvas? && available?)
  end

  # Where "Edit" goes: the Builder for designed and empty pages, the text editor for written ones.
  def self.edit_path(page) = builder_page?(page) ? builder_path(page) : "/admin/pages/#{page.to_param}/edit"

  # Where a page opens in the Builder. `start` only applies while the page is still empty.
  def self.builder_path(page, start: nil, from: nil)
    query = { start: start.presence, from: from.presence }.compact.to_query
    "/builder/page/#{page.id}#{"?#{query}" if query.present?}"
  end
end
