class Page < ApplicationRecord
  include Termable
  include BuilderPayloadPreserving

  # Page layout — mirrors Elementor's Page Layout setting. `template` is the persisted
  # column (kept for compatibility); these are the documented options with copy shown in
  # the editor sidebar.
  TEMPLATES = %w[default full-width landing].freeze

  LAYOUTS = [
    { value: "default", label: "Default", description: "Content in the theme's standard container with header and footer." },
    { value: "full-width", label: "Full width", description: "Edge-to-edge content spanning the full screen; header and footer still show." },
    { value: "landing", label: "Canvas", description: "Blank canvas with no header or footer — ideal for landing pages." }
  ].freeze

  belongs_to :site
  belongs_to :author, class_name: "User"
  belongs_to :parent, class_name: "Page", optional: true
  has_many :children, class_name: "Page", foreign_key: :parent_id, dependent: :nullify

  extend FriendlyId
  friendly_id :title, use: :slugged

  validates :title, presence: true, unless: :draft?
  validates :template, inclusion: { in: TEMPLATES }

  # Content-type template roles. A page marked with one of these replaces the theme's
  # default rendering for that content type (WordPress template hierarchy, builder edition):
  #   single_post — renders one post (the post is the "current item")
  #   archive     — renders a list of posts
  #   index       — the blog index
  #
  # Plugins extend the registry by filtering :page_template_roles. Each definition:
  #   { role:, label:, description:, icon:, plugin:, content: }
  # where `role` is namespaced for plugins (e.g. `commerce.single_product`) to avoid
  # collisions, and `content` is optional default builder content seeded when the role's
  # template page is created. Precedence mirrors WordPress: a user-created template page
  # (storage) always wins over the plugin/core default (registry).
  DEFAULT_TEMPLATE_ROLES = [
    { role: "site_header", label: "Site header", description: "Shared header for Builder pages.", icon: "panel_top", kind: "site_part" },
    { role: "site_footer", label: "Site footer", description: "Shared footer for Builder pages.", icon: "panel_bottom", kind: "site_part" },
    { role: "single_author", label: "Author profile", description: "An author's profile and published posts.", icon: "user" },
    { role: "single_post", label: "Single post", description: "How one blog post renders.", icon: "file_text" },
    { role: "archive", label: "Post archive", description: "The list of blog posts (category, tag, and search).", icon: "list" },
    { role: "index", label: "Blog index", description: "The main blog page at /posts.", icon: "layout_dashboard" }
  ].freeze

  # Roles are lowercase, dot-namespaced (core roles are unprefixed; plugins must prefix).
  TEMPLATE_ROLE_PATTERN = /\A[a-z0-9_]+(?:\.[a-z0-9_]+)*\z/

  def self.template_role_definitions
    definitions = Inkwell::Hooks.filter(:page_template_roles, DEFAULT_TEMPLATE_ROLES.map(&:deep_dup))
    definitions.filter_map do |definition|
      data = definition.symbolize_keys
      role = data[:role].to_s
      next if role.blank? || !role.match?(TEMPLATE_ROLE_PATTERN)

      data.merge(role: role)
    end
  end

  def self.template_roles
    template_role_definitions.map { |definition| definition[:role] }
  end

  def self.template_role_definition(role)
    template_role_definitions.find { |definition| definition[:role] == role.to_s }
  end

  validates :template_for, inclusion: { in: ->(_record) { Page.template_roles } }, allow_nil: true
  before_validation { self.template_for = nil if template_for.blank? }

  validates :template_for, uniqueness: { scope: :site_id }, allow_nil: true
  validate :parent_belongs_to_site

  # Public routes only resolve published templates. Drafts remain available in admin.
  def self.template_for(site, role)
    site.pages.published.find_by(template_for: role)
  end

  def draft?
    status == "draft" || status.blank?
  end

  scope :published, -> { where(status: "published") }
  scope :ordered, -> { order(:menu_order) }

  validates :public_path, uniqueness: { scope: :site_id }, allow_nil: true
  validate :public_path_must_be_local

  def public_path_must_be_local
    return if public_path.nil?
    if public_path.match?(%r{\A/(?:admin|users|api|mcp|github|builder|plugins|posts|pages|authors|tags|docs|media)(?:/|\z)}) || %w[/sitemap.xml /feed.xml /signup /new-site].include?(public_path)
      errors.add(:public_path, "conflicts with an application route")
    end
    unless public_path.match?(%r{\A/(?!/)[^?#\s]*\z}) && !public_path.split("/").any? { |part| [".", ".."].include?(part) }
      errors.add(:public_path, "must be an absolute local path without a query or fragment")
    end
  end

  LIVE_RENDER_MODES = %w[native original_import].freeze

  validates :live_render_mode, inclusion: { in: LIVE_RENDER_MODES }

  def original_import_available?
    original_import_html.present? && original_import_url.present?
  end

  def publish_native!
    publish_draft!
    update!(live_render_mode: "native")
    Inkwell::Hooks.fire(:page_published, self)
  end

  def publish_original_import!
    raise ActiveRecord::RecordInvalid, self unless original_import_available?

    update!(status: "published", live_render_mode: "original_import")
    Inkwell::Hooks.fire(:page_published, self)
  end

  def layout_label
    LAYOUTS.find { |l| l[:value] == template }&.dig(:label) || template.humanize
  end

  # Public URL path, used by dynamic content bindings (`{{ page.url }}`).
  def url
    public_path.presence || "/pages/#{slug}"
  end

  def content_blocks
    content || []
  end

  # A page designed entirely in the builder is the whole page: it publishes on the bare canvas
  # (layouts/canvas), with no theme chrome or theme stylesheet, so the live page is what the author
  # saw in the editor. Headers and footers come from the builder's own site parts.
  def builder_canvas?(blocks = content_blocks)
    blocks.present? && blocks.all? { |block| block["type"] == "page_builder" }
  end

  # Nothing on it yet, in the draft or live: the Builder is the right place to open it.
  def blank_canvas?
    [ editing_blocks, content_blocks ].all? { |blocks| blocks.blank? || blocks.all? { |block| empty_text_block?(block) } }
  end

  # The text editor saves an untouched page as one empty paragraph.
  def empty_text_block?(block)
    %w[paragraph heading].include?(block["type"]) && ActionController::Base.helpers.strip_tags(block.dig("data", "text").to_s).gsub("&nbsp;", " ").blank?
  end

  # True when the builder page asked for page transitions. The canvas layout then repeats the
  # opt-in in <head>: the browser decides whether the arriving page takes part before its first
  # paint, and the builder's own stylesheet sits in the body, which can be too late.
  def view_transitions?(blocks = content_blocks)
    builder_canvas?(blocks) && blocks.any? { |block| block.dig("data", "html").to_s.include?("@view-transition") }
  end

  # In-progress draft the editor works on; committed to `content` on publish (see publish_draft!).
  def editing_blocks
    draft = draft_content
    if stale_builder_draft?(draft)
      content || []
    else
      draft || content || []
    end
  end

  # A draft whose page_builder block carries no HTML while the published content does is stale
  # (e.g. an accidental autosave of an empty build) — never let it blank out the real design.
  def stale_builder_draft?(draft)
    return false unless draft.is_a?(Array)

    draft_builder = draft.select { |b| b["type"] == "page_builder" }
    return false if draft_builder.empty? || draft_builder.any? { |b| b["data"]["html"].to_s.present? }

    content_blocks.any? { |b| b["type"] == "page_builder" && b["data"]["html"].to_s.present? }
  end

  def publish_draft!
    with_lock do
      blocks = if template_for.present?
        draft_content.nil? ? content_blocks : draft_content
      else
        publishable_draft_content
      end
      update!(content: blocks, draft_content: nil, status: "published")
    end
  end

  # --- SEO helpers ---

  def seo_title_display
    seo_title.presence || title
  end

  def seo_description_display
    seo_description.presence || auto_meta_description
  end

  def seo_og_title
    og_title.presence || title
  end

  def seo_og_description
    og_description.presence || seo_description.presence || auto_meta_description
  end

  def seo_og_image
    og_image_url.presence
  end

  def canonical_url
    canonical_url_override.presence || public_path.presence || "/pages/#{seo_slug_override.presence || slug}"
  end

  def auto_meta_description
    ContentDocument.new(content_blocks).text.presence&.truncate(300)
  end

  def content=(value)
    super(parse_json_value(value))
  end

  def draft_content=(value)
    super(parse_json_value(value))
  end

  def breadcrumbs
    parent ? parent.breadcrumbs + [ self ] : [ self ]
  end

  private

  def parent_belongs_to_site
    return unless parent
    errors.add(:parent, "must belong to this site") unless parent.site_id == site_id
  end

  def parse_json_value(value)
    return value unless value.is_a?(String)
    JSON.parse(value)
  rescue JSON::ParserError
    value
  end
end
