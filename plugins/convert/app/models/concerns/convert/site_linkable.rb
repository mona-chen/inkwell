# frozen_string_literal: true

module Convert
  module SiteLinkable
    extend ActiveSupport::Concern

    included do
      has_one :convert_site_link, class_name: "Convert::SiteLink", dependent: :destroy
    end
  end
end
