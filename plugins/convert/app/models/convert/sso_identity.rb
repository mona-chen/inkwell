# frozen_string_literal: true

module Convert
  # Per-site mapping from a Convert email to the Inkwell user that represents that person
  # on the site. The same email on another customer site resolves to a separate user, so
  # tenant access stays independent and `users.email` never needs to be shared.
  class SsoIdentity < ApplicationRecord
    self.table_name = "convert_sso_identities"

    belongs_to :site
    belongs_to :user

    before_validation :normalize_email

    validates :email, presence: true, uniqueness: { scope: :site_id }

    private

    def normalize_email
      self.email = email.to_s.strip.downcase
    end
  end
end
