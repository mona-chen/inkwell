# frozen_string_literal: true

module Convert
  # Find-or-create the Inkwell user named by a verified SSO payload. Lookup is scoped to
  # users who already belong to this site; an email owned by another site is rejected so a
  # tenant cannot sign in as a user from a different site (or a platform super-admin).
  module SsoUsers
    module_function

    def find_or_create!(site:, payload:)
      email = payload["email"].to_s.strip.downcase
      raise ActiveRecord::RecordInvalid.new(User.new) unless email.match?(URI::MailTo::EMAIL_REGEXP)

      name = payload["name"].to_s.strip.presence || email.split("@").first
      membership_role = payload["role"].to_s == "admin" ? "admin" : "editor"
      user = find_site_user(site, email)

      if user.nil?
        raise ActiveRecord::RecordInvalid.new(User.new) if User.exists?(email: email)

        role = membership_role == "admin" ? Convert::Roles.site_owner! : Convert::Roles.editor!
        user = User.create!(
          name: name,
          email: email,
          password: SecureRandom.base58(32),
          site: site,
          role: role
        )
      else
        user.update!(name: name) if name.present? && user.name != name
        promote_for_convert!(user, site: site, membership_role: membership_role)
      end

      membership = Multisite::UserSite.find_or_initialize_by(user: user, site: site)
      membership.role = membership_role
      membership.save!
      user
    end

    def find_site_user(site, email)
      candidate = User.find_by(email: email)
      return nil unless candidate

      candidate if candidate.site_id == site.id || candidate.user_sites.exists?(site_id: site.id)
    end

    def promote_for_convert!(user, site:, membership_role:)
      return if user.admin?
      # Only adjust the global Role when this site is the account's primary site; a
      # membership grant on a second site must never escalate their role on their primary
      # site (Roles/capabilities are installation-wide in this Inkwell version).
      return unless user.site_id == site.id

      if membership_role == "admin" && !user.can?(:manage_site)
        user.update!(role: Convert::Roles.site_owner!)
      elsif membership_role == "editor" && !user.can?(:edit_pages) && !user.can?(:publish_posts)
        user.update!(role: Convert::Roles.editor!)
      end
    end
  end
end
