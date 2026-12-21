# frozen_string_literal: true

module Convert
  # Enforces Convert's max_pages entitlement at the model boundary so every write path
  # (admin, Builder save/publish, bulk actions, MCP tools, imports) is covered uniformly.
  module PageLimits
    extend ActiveSupport::Concern

    included do
      validate :convert_page_create_limit, on: :create
      validate :convert_page_publish_limit, on: :update
    end

    private

    def convert_page_limit_link
      return nil if template_for.present?
      return nil unless respond_to?(:site) && site.present?
      return nil unless defined?(Convert::SiteLink)

      Convert::SiteLink.find_by(site_id: site.id)
    end

    def convert_page_create_limit
      link = convert_page_limit_link
      return unless link

      limit = Convert::Entitlements.max_pages(link)
      return if limit.nil?
      return if status == "trashed"

      existing = site.pages.where(template_for: nil).where.not(status: "trashed")
      existing = existing.where.not(id: id) if persisted?
      return if existing.count < limit

      errors.add(:base, "Page limit reached: your Convert plan allows #{limit} page(s). Upgrade in Convert to add more pages.")
    end

    def convert_page_publish_limit
      return unless status == "published" && status_changed? && status_was != "published"

      link = convert_page_limit_link
      return unless link

      limit = Convert::Entitlements.max_pages(link)
      return if limit.nil?

      published = site.pages.where(template_for: nil, status: "published").where.not(id: id).count
      return if published < limit

      errors.add(:base, "Page limit reached: your Convert plan allows #{limit} published page(s). Upgrade in Convert to add more pages.")
    end
  end
end
