# frozen_string_literal: true

module Convert
  # Provisions (or idempotently updates) an Inkwell site for a Convert organisation.
  # Reuses the multisite registration shape: customer-tier site, site_owner user with a
  # site admin membership, default plugin activations, and a Convert::SiteLink.
  class SiteProvisioner
    class Invalid < StandardError; end

    Result = Struct.new(:site, :link, :created, keyword_init: true)

    SUBDOMAIN_PATTERN = /\A[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])?\z/
    REQUIRED_PLUGIN_SLUGS = %w[convert page_builder].freeze
    RESERVED_SUBDOMAINS = %w[
      admin api app assets blog cdn convert dashboard dev docs mail platform www
      signup sign-in login register my sites site help support status
    ].freeze

    def self.apply_status!(link, status)
      raise ArgumentError, "invalid status" unless Convert::SiteLink::STATUSES.include?(status)

      site = link.site
      ActiveRecord::Base.transaction do
        link.update!(status: status)
        case status
        when "deleted"
          site.update!(active: false)
        when "active", "suspended"
          site.update!(active: true)
        end
      end
      link
    end

    def initialize(payload)
      @payload = payload.is_a?(Hash) ? payload.deep_stringify_keys : {}
    end

    def call
      organisation_id = @payload["organisation_id"].to_s.strip
      raise Invalid, "organisation_id is required" if organisation_id.blank?

      existing = Convert::SiteLink.find_by(organisation_id: organisation_id)
      return update_existing(existing) if existing

      create_new(organisation_id)
    rescue ActiveRecord::RecordNotUnique
      existing = Convert::SiteLink.find_by(organisation_id: organisation_id)
      return update_existing(existing) if existing

      raise Invalid, "site could not be provisioned"
    end

    private

    def create_new(organisation_id)
      subdomain = @payload["subdomain"].to_s.strip.downcase
      validate_subdomain!(subdomain)
      domain = "#{subdomain}.#{Convert::Config.sites_domain}"
      raise Invalid, "That subdomain is already taken." if subdomain_taken?(subdomain, domain)

      owner = validate_owner!(required: true)
      entitlements = normalized_entitlements
      raise Invalid, "owner is required" unless owner

      site = nil
      link = nil
      ActiveRecord::Base.transaction do
        site = Site.create!(
          name: @payload["organisation_name"].to_s.strip.presence || subdomain,
          domain: domain,
          subdomain: subdomain,
          active_theme: "default",
          plan: entitlements["plan"].to_s.presence || "free",
          active: true,
          capability_tier: "customer"
        )
        Convert::Entitlements.apply_to_site!(site, entitlements)
        ensure_required_plugins!(site)
        provision_default_plugins!(site)
        link = Convert::SiteLink.create!(
          site: site,
          organisation_id: organisation_id,
          convert_url: convert_url_value,
          convert_api_key: @payload["convert_api_key"].to_s.presence,
          site_secret: @payload["site_secret"].to_s.presence,
          entitlements: entitlements,
          status: "active"
        )
        ensure_owner!(site, owner)
      end
      Result.new(site: site, link: link, created: true)
    rescue ActiveRecord::RecordInvalid => error
      raise Invalid, error.record.errors.full_messages.to_sentence.presence || "site could not be provisioned"
    end

    def update_existing(link)
      site = link.site
      owner = validate_owner!(required: false)
      entitlements = @payload.key?("entitlements") ? normalized_entitlements : nil

      ActiveRecord::Base.transaction do
        name = @payload["organisation_name"].to_s.strip
        site.update!(name: name) if name.present? && site.name != name

        attributes = {}
        attributes[:convert_url] = convert_url_value if @payload.key?("convert_url") && convert_url_value.present?
        attributes[:convert_api_key] = @payload["convert_api_key"].to_s if @payload["convert_api_key"].to_s.present?
        attributes[:site_secret] = @payload["site_secret"].to_s if @payload["site_secret"].to_s.present?
        attributes[:entitlements] = entitlements if entitlements
        link.update!(attributes) if attributes.any?
        Convert::Entitlements.apply_to_site!(site, entitlements) if entitlements
        ensure_required_plugins!(site)
        ensure_owner!(site, owner) if owner
      end
      Result.new(site: site.reload, link: link.reload, created: false)
    rescue ActiveRecord::RecordInvalid => error
      raise Invalid, error.record.errors.full_messages.to_sentence.presence || "site could not be updated"
    end

    def normalized_entitlements
      value = @payload["entitlements"]
      return {} if value.nil?
      raise Invalid, "entitlements must be an object" unless value.is_a?(Hash)

      Convert::Entitlements.normalize(value)
    end

    def validate_owner!(required:)
      owner = @payload["owner"]
      return nil if owner.nil? && !required
      raise Invalid, "owner is required" if owner.nil? || !owner.is_a?(Hash)

      owner = owner.deep_stringify_keys
      email = owner["email"].to_s.strip.downcase
      return nil if email.blank? && !required
      raise Invalid, "owner email is invalid" unless email.match?(URI::MailTo::EMAIL_REGEXP)

      { "email" => email, "name" => owner["name"].to_s.strip }
    end

    def ensure_owner!(site, owner)
      return nil unless owner

      email = owner["email"].to_s.strip.downcase
      name = owner["name"].presence || email.split("@").first
      identity = Convert::SsoIdentity.find_by(site: site, email: email)
      user = identity.user if identity && owner_user_usable?(identity.user, site)
      user ||= find_reusable_owner(site, email)
      user ||= create_owner_user!(site, email, name)
      save_owner_identity!(identity, site: site, email: email, user: user)

      membership = Multisite::UserSite.find_or_initialize_by(user: user, site: site)
      membership.role = "admin"
      membership.save!
      user
    end

    def owner_user_usable?(user, site)
      return false unless user
      return true unless site.respond_to?(:customer_tier?) && site.customer_tier?

      Convert::SsoUsers.safe_customer_user?(user)
    end

    def find_reusable_owner(site, email)
      candidate = User.find_by(email: email)
      return nil unless candidate
      return nil unless candidate.site_id == site.id || candidate.user_sites.exists?(site_id: site.id)
      return nil unless owner_user_usable?(candidate, site)

      candidate
    end

    def create_owner_user!(site, email, name)
      login_email = User.exists?(email: email) ? Convert::SsoUsers.dedicated_email_for(site, email) : email
      existing = User.find_by(email: login_email)
      if existing
        return existing if owner_user_usable?(existing, site)

        raise Invalid, "owner account could not be provisioned"
      end

      User.create!(
        name: name,
        email: login_email,
        password: SecureRandom.base58(32),
        site: site,
        role: Convert::Roles.site_owner!
      )
    end

    def save_owner_identity!(identity, site:, email:, user:)
      identity ||= Convert::SsoIdentity.find_or_initialize_by(site: site, email: email)
      identity.user = user
      identity.save!
    end

    def provision_default_plugins!(site)
      return unless defined?(InstalledPlugin) && defined?(Multisite::PluginGate)

      InstalledPlugin.where(active: true).find_each do |plugin|
        engine = Inkwell::PluginManager.find(plugin.slug)
        required_capability = engine.respond_to?(:plugin_required_capability) ? engine.plugin_required_capability : nil
        next if required_capability.present? && !site.capability?(required_capability)

        site.plugin_activations.find_or_create_by!(installed_plugin_id: plugin.id) do |activation|
          activation.active = true
        end
      end
    end

    # Convert provisioning depends on the Convert hooks and the Ink Builder UI. Make sure
    # both InstalledPlugin rows exist and are globally active, their hooks are registered
    # in this process, and the new site has an explicit active activation (so deactivation
    # rows or global-mode settings cannot hide them).
    def ensure_required_plugins!(site)
      return unless defined?(InstalledPlugin)

      REQUIRED_PLUGIN_SLUGS.each do |slug|
        engine = defined?(Inkwell::PluginManager) ? Inkwell::PluginManager.find(slug) : nil
        record = InstalledPlugin.find_or_create_by!(slug: slug) do |plugin|
          plugin.name = engine&.plugin_name.presence || slug.humanize
          plugin.version = engine&.plugin_version
        end
        activate_plugin_record!(record, engine, slug) unless record.active?
        register_plugin_hooks!(slug, engine)
        activate_plugin_for_site!(site, record)
      end
    end

    def activate_plugin_record!(record, engine, slug)
      if defined?(Inkwell::PluginManager) && engine && Inkwell::PluginManager.respond_to?(:activate!)
        Inkwell::PluginManager.activate!(slug)
      else
        record.update!(active: true)
        engine&.instance&.on_activate
      end
    end

    def register_plugin_hooks!(slug, engine)
      return unless defined?(Inkwell::Hooks) && engine.respond_to?(:instance)
      return unless engine.instance.respond_to?(:on_activate)

      listeners = Inkwell::Hooks.listeners_for(slug)
      return if listeners[:actions].any? || listeners[:filters].any?

      engine.instance.on_activate
    end

    def activate_plugin_for_site!(site, record)
      return unless defined?(Multisite::PluginGate) && defined?(Multisite::SitePluginActivation)
      return unless site.respond_to?(:plugin_activations)

      activation = site.plugin_activations.find_or_initialize_by(installed_plugin_id: record.id)
      activation.active = true
      activation.save! if activation.changed?
      clear_plugin_gate_cache!(site)
    end

    def clear_plugin_gate_cache!(site)
      cache = Thread.current[:multisite_plugin_gate]
      return unless cache.is_a?(Hash)

      cache.delete_if { |(cached_site_id, _slug), _value| cached_site_id == site.id }
    end

    def validate_subdomain!(subdomain)
      raise Invalid, "Please choose a subdomain." if subdomain.blank?
      unless subdomain.match?(SUBDOMAIN_PATTERN)
        raise Invalid, "Subdomain can only contain lowercase letters, numbers, and hyphens (no leading/trailing hyphens)."
      end
      raise Invalid, "That subdomain is reserved." if RESERVED_SUBDOMAINS.include?(subdomain)
    end

    def subdomain_taken?(subdomain, domain)
      Site.where(subdomain: subdomain).or(Site.where("lower(domain) = ?", domain.downcase)).exists?
    end

    def convert_url_value
      @payload["convert_url"].to_s.strip.presence
    end
  end
end
