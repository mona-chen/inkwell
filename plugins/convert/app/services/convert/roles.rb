# frozen_string_literal: true

module Convert
  # Site roles used for Convert-provisioned owners and SSO users. Kept in sync with the
  # capabilities registrations assign to site owners.
  module Roles
    CAPABILITIES = {
      "site_owner" => %w[
        manage_site manage_users publish_posts edit_others_posts delete_posts
        edit_pages manage_menus moderate_comments upload_media
      ],
      "editor" => %w[publish_posts edit_others_posts edit_pages upload_media moderate_comments]
    }.freeze

    module_function

    def site_owner!
      ensure_role!("site_owner")
    end

    def editor!
      ensure_role!("editor")
    end

    def ensure_role!(name)
      role = Role.find_or_initialize_by(name: name)
      if role.new_record? || role.capabilities.blank?
        role.capabilities = CAPABILITIES.fetch(name)
        role.save!
      end
      role
    end
  end
end
