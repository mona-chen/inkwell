# frozen_string_literal: true

module Convert
  # Admin settings for a linked site (hidden from navigation when the site is not linked).
  class SettingsController < Admin::BaseController
    require_admin_capability! :manage_site

    def show
      link = Current.site&.convert_site_link
      raise ActiveRecord::RecordNotFound unless link

      render Convert::SettingsPage.new(site: Current.site, link: link)
    end
  end
end
