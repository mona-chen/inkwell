# frozen_string_literal: true

module Convert
  # Enforces Convert's custom_domains entitlement whenever a custom domain is added.
  module SiteCustomDomainLimit
    extend ActiveSupport::Concern

    included do
      validate :convert_custom_domain_limit, on: :create
    end

    private

    def convert_custom_domain_limit
      return unless site && defined?(Convert::SiteLink)

      link = Convert::SiteLink.find_by(site_id: site.id)
      return unless link

      limit = Convert::Entitlements.custom_domains(link)
      return if limit.nil?
      return if site.custom_domains.where.not(id: id).count < limit

      errors.add(:base, "Custom domain limit reached: your Convert plan allows #{limit} custom domain(s). Upgrade in Convert to add more domains.")
    end
  end
end
