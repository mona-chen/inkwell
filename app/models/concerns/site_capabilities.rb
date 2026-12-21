# Per-site capability tiers.
#
# Inkwell hosts sites for different trust levels. A `trusted` site (the default, e.g. the
# bundled blog) keeps every feature. A `customer` site is operated by a customer whose
# admins are untrusted with server-side code or installation-wide state, so only the safe
# subset of capabilities is enabled.
#
# Every server-side entry point for a capability must call `Site#capability?` (directly or
# through the capability-gated controller/MCP helpers) before doing the work — hiding UI or
# navigation is presentation only.
module SiteCapabilities
  extend ActiveSupport::Concern

  # name => { trusted:, customer:, description: }
  CAPABILITIES = {
    theme_install: {
      trusted: true, customer: false,
      description: "Install themes from GitHub repositories or ZIP packages, connect a GitHub App and manage theme repository sources."
    },
    theme_delete: {
      trusted: true, customer: false,
      description: "Delete installed themes, which removes the release for the whole installation."
    },
    theme_code_edit: {
      trusted: true, customer: false,
      description: "Edit theme routes, regions and parts that store server-side ERB/template code."
    },
    live_plugins: {
      trusted: true, customer: false,
      description: "Deploy and activate live frontend plugins (CSS/JavaScript) on the public site."
    },
    plugin_management: {
      trusted: true, customer: false,
      description: "Activate or deactivate installed Rails plugins for the whole installation."
    },
    mcp_write: {
      trusted: true, customer: false,
      description: "Allow Agent Access (MCP) credentials to run write tools. Read tools remain available."
    },
    raw_html_server: {
      trusted: true, customer: false,
      description: "Store and serve raw imported HTML server-side (website imports and original-import publishing)."
    },
    custom_code: {
      trusted: true, customer: true,
      description: "Site-wide custom CSS/scripts and per-page Builder custom CSS/JS."
    }
  }.freeze

  TIERS = %w[trusted customer].freeze

  # Themes a customer site may activate. Trusted sites may activate any installed theme.
  DEFAULT_CUSTOMER_THEME_ALLOWLIST = %w[default mono].freeze
  CUSTOMER_THEME_ALLOWLIST_SETTING = "customer_theme_allowlist"

  included do
    validates :capability_tier, inclusion: { in: TIERS }
  end

  # The site's tier (defaults to trusted for records built before the column is read).
  def capability_tier
    super.presence || "trusted"
  end

  def trusted_tier?
    capability_tier == "trusted"
  end

  def customer_tier?
    capability_tier == "customer"
  end

  # Per-site overrides live in `sites.settings["capabilities"]`. Overrides may only
  # *restrict* a capability the tier grants; the one exception is `custom_code`, which can
  # be granted to a site whose tier default is off (entitlements will drive this later).
  def capability_overrides
    raw = settings.is_a?(Hash) ? settings["capabilities"] : nil
    raw.is_a?(Hash) ? raw.stringify_keys : {}
  end

  def capability?(name)
    key = name.to_sym
    definition = CAPABILITIES.fetch(key) do
      raise ArgumentError, "Unknown site capability: #{name.inspect}"
    end

    default = definition.fetch(capability_tier.to_sym)
    override = capability_overrides[key.to_s]
    return default if override.nil?

    requested = ActiveModel::Type::Boolean.new.cast(override)
    return requested if key == :custom_code
    return default unless default

    # Restricted-only: an override can turn off a granted capability, never grant a denied one.
    requested ? default : false
  end

  def capabilities
    CAPABILITIES.keys.index_with { |name| capability?(name) }
  end

  # Installed theme releases this site is allowed to activate, or nil when unrestricted
  # (trusted tier).
  def allowed_theme_releases
    return nil if trusted_tier?

    tokens = settings[CUSTOMER_THEME_ALLOWLIST_SETTING] if settings.is_a?(Hash)
    tokens = setting(CUSTOMER_THEME_ALLOWLIST_SETTING, nil) if tokens.nil?
    list = case tokens
    when Array then tokens
    when String then tokens.split(/[\s,]+/)
    else DEFAULT_CUSTOMER_THEME_ALLOWLIST
    end
    Array(list).map(&:to_s).reject(&:blank?).uniq
  end

  def theme_activation_allowed?(slug)
    allowed = allowed_theme_releases
    allowed.nil? || allowed.include?(slug.to_s)
  end

  # Standard 403 message shared by controllers, API and MCP enforcement points.
  def self.denied_message(capability, site: nil)
    tier = site&.capability_tier || "unknown"
    "Forbidden: the #{capability.to_s.tr('_', ' ')} capability is disabled for this site (capability tier: #{tier})."
  end
end
