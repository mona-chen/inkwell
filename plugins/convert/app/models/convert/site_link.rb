# frozen_string_literal: true

module Convert
  # One Inkwell site linked to a Convert organisation. Convert is the system of record for
  # plans, entitlements and people; this row stores the per-site credentials (encrypted at
  # rest with Active Record Encryption) and the entitlement snapshot Inkwell enforces.
  class SiteLink < ApplicationRecord
    self.table_name = "convert_site_links"

    STATUSES = %w[active suspended deleted].freeze

    belongs_to :site

    encrypts :convert_api_key
    encrypts :site_secret

    validates :organisation_id, presence: true, uniqueness: true
    validates :site_id, uniqueness: true
    validates :status, inclusion: { in: STATUSES }

    after_save :sync_entitlements_to_site

    scope :active, -> { where(status: "active") }

    def active?
      status == "active"
    end

    def suspended?
      status == "suspended"
    end

    def deleted?
      status == "deleted"
    end

    def effective_convert_url
      convert_url.presence || Convert::Config.convert_url
    end

    def entitlement(key)
      entitlements.is_a?(Hash) ? entitlements[key.to_s] : nil
    end

    def remove_branding?
      Convert::Entitlements.remove_branding?(self)
    end

    private

    # Keep the site's entitlement-driven capability override and plan in sync even when a
    # link is created or updated outside the platform API (console, seeds, tests).
    def sync_entitlements_to_site
      return unless site

      Convert::Entitlements.apply_to_site!(site, entitlements || {})
    end
  end
end
