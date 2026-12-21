class Post < ApplicationRecord
  include Termable
  include Revisable
  include BuilderPayloadPreserving

  belongs_to :site
  belongs_to :author, class_name: "User"
  has_many :comments, dependent: :destroy
  belongs_to :featured_image, class_name: "MediaItem", optional: true

  extend FriendlyId
  friendly_id :title, use: :slugged

  validates :title, presence: true
  validate :featured_image_belongs_to_site

  scope :published, -> { where(status: "published").where("published_at <= ?", Time.current) }
  scope :scheduled, -> { where(status: "scheduled").where("scheduled_for > ?", Time.current) }
  scope :recent, -> { order(published_at: :desc) }

  before_save :set_published_at, if: -> { status_changed? && status == "published" }
  after_update :create_revision!, if: -> { saved_change_to_content? || saved_change_to_title? }
  after_commit :fire_published_hook, on: [ :create, :update ], if: -> { saved_change_to_status? && status == "published" }

  # `content` is the *live* published array of block hashes:
  # [{ "type" => "paragraph", "data" => { "text" => "..." } }]. `draft_content` holds the
  # editor's in-progress work and is only committed to `content` by an explicit publish/update —
  # see `publish_draft!`. This is the WordPress model: typing/autosave never touches the
  # live page; publishing is a deliberate action.
  def content_blocks
    content || []
  end

  # What the editor should show: the in-progress draft if one exists, else the live content.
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

  # Rough reading time based on visible text (~200 wpm).
  def reading_time
    words = ContentDocument.new(content_blocks).words.size
    [ (words / 220.0).ceil, 1 ].max
  end

  def featured_image_belongs_to_site
    return unless featured_image
    errors.add(:featured_image, "must be an image from this site's media library") unless featured_image.site_id == site_id
  end

  # Featured image URL: explicit featured_image (media library) or the first image block.
  def featured_image_url
    featured_image&.url || content_blocks.find { |b| b["type"] == "image" }&.dig("data", "url")
  end

  # Public URL path, used by dynamic content bindings (`{{ post.url }}`).
  def url
    "/posts/#{slug}"
  end

  # --- SEO helpers (used by the SEO plugin's meta tag builder) ---

  def seo_title_display
    seo_title.presence || title
  end

  def seo_description_display
    seo_description.presence || excerpt.presence || auto_meta_description
  end

  def seo_og_title
    og_title.presence || title
  end

  def seo_og_description
    og_description.presence || seo_description.presence || auto_meta_description
  end

  def seo_og_image
    og_image_url.presence || featured_image_url
  end

  def canonical_url
    canonical_url_override.presence || "/posts/#{seo_slug_override.presence || slug}"
  end

  def auto_meta_description
    ContentDocument.new(content_blocks).text.presence&.truncate(300)
  end

  # Commit the working copy to the live content and publish. Creating a revision first captures
  # the previously-published version so the change is reversible.
  def publish_draft!
    with_lock do
      @skip_revision = true
      revisions.create!(user: Current.user || author, title_snapshot: title, content_snapshot: content || [])
      next_content = publishable_draft_content
      attributes = { content: next_content, draft_content: nil, status: "published" }
      # A meaningful content change to an already-live post is what readers (and search
      # engines) see as "Updated"; metadata-only saves don't move this date.
      attributes[:content_modified_at] = Time.current if status == "published" && published_at.present? && next_content != content
      update!(attributes)
    ensure
      @skip_revision = false
    end
  end

  # Scheduled posts go live with their reviewed draft, exactly like an explicit publish.
  def publish_scheduled!
    with_lock do
      attributes = { status: "published", published_at: scheduled_for || Time.current }
      attributes[:content] = publishable_draft_content if draft_content.present?
      attributes[:draft_content] = nil
      update!(attributes)
    end
  end

  # The editor submits `content` as a JSON string; jsonb columns don't auto-parse a string
  # (they store it as a JSON string, double-encoding it). Accept both array and string forms.
  # Applied to both `content` and `draft_content` via a shared coercion.
  def content=(value)
    super(parse_json_value(value))
  end

  def draft_content=(value)
    super(parse_json_value(value))
  end

  def should_generate_new_friendly_id?
    slug.blank?
  end

  private

  def parse_json_value(value)
    return value unless value.is_a?(String)
    JSON.parse(value)
  rescue JSON::ParserError
    value
  end

  def set_published_at
    self.published_at ||= Time.current
  end

  def create_revision!
    return if @skip_revision
    revisions.create!(user: Current.user || author, title_snapshot: title_before_last_save || title, content_snapshot: content_before_last_save || content)
  end

  def fire_published_hook
    Inkwell::Hooks.fire(:post_published, self)
  end
end
