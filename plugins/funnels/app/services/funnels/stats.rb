module Funnels
  # Per-step numbers for a funnel over a period:
  #   visitors   — people who reached the step,
  #   continued  — of those, people who went on (submitted / clicked through, or reached the next step),
  #   rate       — continued / visitors.
  # Plus the funnel's overall conversion: entry visitors who reached the final step.
  class Stats
    PERIODS = { "7d" => 7.days, "30d" => 30.days, "90d" => 90.days, "all" => nil }.freeze

    Row = Struct.new(:step, :visitors, :continued, keyword_init: true) do
      def rate = visitors.zero? ? nil : (continued.to_f / visitors)
    end

    attr_reader :funnel, :period

    def initialize(funnel, period: "30d")
      @funnel = funnel
      @period = PERIODS.key?(period.to_s) ? period.to_s : "30d"
    end

    def since
      span = PERIODS[@period]
      span && span.ago
    end

    def rows
      @rows ||= begin
        steps = funnel.steps.to_a
        tokens = steps.to_h { |step| [step.id, scoped(step).pluck(:visitor_token).to_set] }
        converted = steps.to_h { |step| [step.id, scoped(step).where.not(converted_at: nil).pluck(:visitor_token).to_set] }
        steps.each_with_index.map do |step, index|
          here = tokens[step.id]
          following = steps[index + 1]
          went_on = following ? (converted[step.id] | (here & tokens[following.id])) : converted[step.id]
          Row.new(step: step, visitors: here.size, continued: (went_on & here).size)
        end
      end
    end

    def entry_visitors = rows.first&.visitors.to_i

    def completed
      return 0 if rows.empty?
      return rows.first.continued if rows.size == 1

      rows.last.visitors
    end

    def conversion_rate
      entry_visitors.zero? ? nil : completed.to_f / entry_visitors
    end

    private

    def scoped(step)
      relation = Funnels::Visit.where(step_id: step.id)
      since ? relation.where(created_at: since..) : relation
    end
  end
end
