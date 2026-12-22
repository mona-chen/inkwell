# frozen_string_literal: true

require "digest"

module Convert
  # Resolves the Inkwell user for a verified Convert SSO payload. Each site keeps its own
  # identity map (site + lowercased email -> user), so one Convert person can sign in to
  # several customer sites as independent, site-scoped users without sharing a global
  # `users.email` row.
  #
  # Customer-site SSO has an account-takeover guard: it only ever signs in (or attaches a
  # membership to) a user whose home site and every membership are customer-tier,
  # Convert-linked sites. An email that belongs to a trusted-tier user (or platform admin)
  # resolves to a dedicated per-site user with an internal login address instead.
  module SsoUsers
    module_function

    def find_or_create!(site:, payload:)
      email = normalize_email(payload["email"])
      raise ActiveRecord::RecordInvalid.new(User.new) unless email.match?(URI::MailTo::EMAIL_REGEXP)

      name = payload["name"].to_s.strip.presence || email.split("@").first
      membership_role = payload["role"].to_s == "admin" ? "admin" : "editor"

      user = resolve_user(site: site, email: email, name: name, membership_role: membership_role)
      if site.respond_to?(:customer_tier?) && site.customer_tier? && !safe_customer_user?(user)
        raise ActiveRecord::RecordInvalid.new(user)
      end

      user.update!(name: name) if name.present? && user.name != name
      sync_role_for_convert!(user, site: site, membership_role: membership_role)

      membership = Multisite::UserSite.find_or_initialize_by(user: user, site: site)
      membership.role = membership_role
      membership.save!
      user
    end

    def normalize_email(value)
      value.to_s.strip.downcase
    end

    def dedicated_email_for(site, email)
      digest = Digest::SHA256.hexdigest(normalize_email(email))[0, 16]
      "convert-#{site.id}-#{digest}@sso.invalid"
    end

    # A customer-site SSO user must belong only to customer-tier, Convert-linked sites and
    # must not be a platform super-admin.
    def safe_customer_user?(user)
      return false unless user
      return false if user.admin?

      sites = ([ user.site ] + user.user_sites.includes(:site).map(&:site)).compact.uniq
      sites.any? && sites.all? { |member_site| customer_convert_site?(member_site) }
    end

    def customer_convert_site?(site)
      site.present? && site.respond_to?(:customer_tier?) && site.customer_tier? &&
        defined?(Convert::SiteLink) && Convert::SiteLink.exists?(site_id: site.id)
    end

    def resolve_user(site:, email:, name:, membership_role:)
      identity = Convert::SsoIdentity.find_by(site: site, email: email)
      return identity.user if identity && usable_user_for_site?(identity.user, site)

      reusable = find_reusable_user(site: site, email: email)
      if reusable
        save_identity!(identity, site: site, email: email, user: reusable)
        return reusable
      end

      user = create_user!(site: site, email: email, name: name, membership_role: membership_role)
      save_identity!(identity, site: site, email: email, user: user)
      user
    end

    def save_identity!(identity, site:, email:, user:)
      identity ||= Convert::SsoIdentity.find_or_initialize_by(site: site, email: email)
      identity.user = user
      identity.save!
    end

    def usable_user_for_site?(user, site)
      return false unless user
      return true unless site.respond_to?(:customer_tier?) && site.customer_tier?

      safe_customer_user?(user)
    end

    def find_reusable_user(site:, email:)
      candidate = User.find_by(email: email)
      return nil unless candidate
      return nil unless candidate.site_id == site.id || candidate.user_sites.exists?(site_id: site.id)
      return nil unless usable_user_for_site?(candidate, site)

      candidate
    end

    def create_user!(site:, email:, name:, membership_role:)
      # Customer sites always get a dedicated per-site account with an internal login
      # address; a trusted site may keep the real email when no account already owns it.
      login_email = if site.customer_tier? || User.exists?(email: email)
                      dedicated_email_for(site, email)
                    else
                      email
                    end
      existing = User.find_by(email: login_email)
      if existing
        return existing if usable_user_for_site?(existing, site)

        raise ActiveRecord::RecordInvalid.new(existing)
      end

      role = membership_role == "admin" ? Convert::Roles.site_owner! : Convert::Roles.editor!
      User.create!(
        name: name,
        email: login_email,
        password: SecureRandom.base58(32),
        site: site,
        role: role
      )
    end

    def sync_role_for_convert!(user, site:, membership_role:)
      return if user.admin?
      # Roles/capabilities are installation-wide in this Inkwell version, so only sync the
      # global role when this site is the account's primary site. A membership grant on a
      # second site must never change their role on their primary site.
      return unless user.site_id == site.id

      desired_role = membership_role == "admin" ? Convert::Roles.site_owner! : Convert::Roles.editor!
      user.update!(role: desired_role) unless user.role_id == desired_role.id
    end
  end
end
