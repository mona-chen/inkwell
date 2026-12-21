# frozen_string_literal: true

module Convert
  module SiteLinkable
    extend ActiveSupport::Concern

    included do
      has_one :convert_site_link, class_name: "Convert::SiteLink", dependent: :destroy
      has_many :convert_sso_identities, class_name: "Convert::SsoIdentity", dependent: :destroy
    end
  end
end
