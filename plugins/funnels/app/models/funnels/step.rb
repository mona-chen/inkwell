module Funnels
  class Step < ApplicationRecord
    self.table_name = "funnels_steps"

    KINDS = {
      "landing" => "Landing",
      "optin" => "Opt-in",
      "sales" => "Sales",
      "checkout" => "Checkout",
      "upsell" => "Upsell",
      "thank_you" => "Thank you"
    }.freeze

    STARTERS = { "landing" => "landing", "optin" => "landing", "sales" => "sales", "checkout" => "sales", "upsell" => "sales", "thank_you" => "thanks" }.freeze

    belongs_to :funnel, class_name: "Funnels::Funnel", inverse_of: :steps
    belongs_to :page
    has_many :visits, class_name: "Funnels::Visit", dependent: :delete_all

    validates :name, presence: true, length: { maximum: 120 }
    validates :kind, inclusion: { in: KINDS.keys }
    validates :page_id, uniqueness: { message: "is already a step in a funnel" }
    validate :page_on_same_site

    before_validation :assign_position, on: :create

    def kind_label = KINDS[kind]

    # Opening an empty step's page starts it from the design for its kind.
    def builder_path
      starter = STARTERS[kind]
      starter = "lead" if kind == "optin" && PageStarters.find(funnel.site, "lead")
      PageStarters.builder_path(page, start: (starter if page.blank_canvas?), from: "/plugins/funnels/#{funnel_id}")
    end

    def last? = funnel.next_step(self).nil?

    private

    def assign_position
      self.position ||= (funnel&.steps&.maximum(:position) || 0) + 1
    end

    def page_on_same_site
      return if page.nil? || funnel.nil?

      errors.add(:page, "must belong to this site") unless page.site_id == funnel.site_id
    end
  end
end
