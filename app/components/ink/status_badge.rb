module Ink
  # Status pill with a dot. Pass a known status or an explicit tone.
  class StatusBadge < Component
    TONES = {
      "published" => :success, "live" => :success, "active" => :success, "approved" => :success, "completed" => :success, "connected" => :success,
      "scheduled" => :info, "running" => :info, "pending" => :warning, "draft" => :neutral, "review" => :warning, "queued" => :info,
      "trashed" => :danger, "spam" => :danger, "failed" => :danger, "error" => :danger, "inactive" => :neutral, "deactivated" => :neutral, "suspended" => :danger
    }.freeze

    def initialize(status, label: nil, tone: nil, dot: true)
      @status = status.to_s
      @label = label || @status.tr("_", " ").capitalize
      @tone = tone || TONES.fetch(@status.downcase, :neutral)
      @dot = dot
    end

    def view_template
      classes = ["ink-status"]
      classes << "ink-status--#{@tone}" unless @tone == :neutral
      classes << "ink-status--plain" unless @dot
      span(class: classes.join(" ")) { @label }
    end
  end
end
