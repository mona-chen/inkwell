module Funnels
  # An ordered path of pages a visitor moves through: landing → opt-in → thank you, or a
  # sales sequence. Steps point at ordinary pages, so each step is designed in the Builder.
  class Funnel < ApplicationRecord
    self.table_name = "funnels_funnels"

    STATUSES = %w[draft live].freeze

    belongs_to :site
    has_many :steps, -> { order(:position) }, class_name: "Funnels::Step", inverse_of: :funnel, dependent: :destroy
    has_many :visits, class_name: "Funnels::Visit", dependent: :delete_all

    validates :name, presence: true, length: { maximum: 120 }
    validates :status, inclusion: { in: STATUSES }

    scope :live, -> { where(status: "live") }

    def live? = status == "live"

    def entry_step = steps.first

    # The step after `step`, or nil on the last one.
    def next_step(step)
      steps.detect { |candidate| candidate.position > step.position }
    end

    # Renumber 1..n in the current order (after a delete or move).
    def renumber!
      steps.reload.each_with_index do |step, index|
        step.update_column(:position, index + 1) unless step.position == index + 1
      end
    end
  end
end
