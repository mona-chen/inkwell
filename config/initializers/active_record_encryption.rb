# frozen_string_literal: true

# Active Record encryption keys for encrypted plugin credentials (for example
# Convert::SiteLink#convert_api_key and #site_secret). Configure real keys through
# credentials.active_record_encryption or the standard ACTIVE_RECORD_ENCRYPTION_* env vars
# in production. Development and test use fixed local fallbacks so encrypted columns work
# out of the box without committing real secrets.
configured = ActiveRecord::Encryption.config
credentials = Rails.application.credentials.dig(:active_record_encryption) || {}

primary_key = ENV["ACTIVE_RECORD_ENCRYPTION_PRIMARY_KEY"].to_s.presence ||
  (credentials[:primary_key] if credentials.respond_to?(:[]) && credentials[:primary_key].present?)
deterministic_key = ENV["ACTIVE_RECORD_ENCRYPTION_DETERMINISTIC_KEY"].to_s.presence ||
  (credentials[:deterministic_key] if credentials.respond_to?(:[]) && credentials[:deterministic_key].present?)
key_derivation_salt = ENV["ACTIVE_RECORD_ENCRYPTION_KEY_DERIVATION_SALT"].to_s.presence ||
  (credentials[:key_derivation_salt] if credentials.respond_to?(:[]) && credentials[:key_derivation_salt].present?)

if Rails.env.local?
  primary_key ||= "inkwell-local-primary-key-32bytes!!"
  deterministic_key ||= "inkwell-local-deterministic-key-32"
  key_derivation_salt ||= "inkwell-local-key-derivation-salt"
end

configured.primary_key = primary_key if primary_key.present?
configured.deterministic_key = deterministic_key if deterministic_key.present?
configured.key_derivation_salt = key_derivation_salt if key_derivation_salt.present?
