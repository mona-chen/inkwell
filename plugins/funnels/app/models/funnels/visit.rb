module Funnels
  class Visit < ApplicationRecord
    self.table_name = "funnels_visits"

    TOKEN_FORMAT = /\A[0-9a-f]{32}\z/

    belongs_to :funnel, class_name: "Funnels::Funnel"
    belongs_to :step, class_name: "Funnels::Step"

    validates :visitor_token, format: { with: TOKEN_FORMAT }

    # Records the visitor reaching `step` (once) and, with `converted`, that they went on.
    def self.record!(step:, visitor_token:, converted: false)
      visit = find_or_create_by!(step_id: step.id, visitor_token: visitor_token) { |row| row.funnel_id = step.funnel_id }
      visit.update_column(:converted_at, Time.current) if converted && visit.converted_at.nil?
      visit
    rescue ActiveRecord::RecordNotUnique
      retry
    end
  end
end
