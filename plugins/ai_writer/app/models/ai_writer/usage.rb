module AiWriter
  # Requests a hosted site has made this month on the server's shared key.
  class Usage < ApplicationRecord
    self.table_name = "ai_writer_usages"
    DEFAULT_MONTHLY_LIMIT = 50

    belongs_to :site

    def self.monthly_limit
      Integer(ENV["AI_SHARED_MONTHLY_REQUESTS"].presence || DEFAULT_MONTHLY_LIMIT, exception: false) || DEFAULT_MONTHLY_LIMIT
    end

    # Counts one request and returns true, or returns false once the month's allowance is spent.
    # A single statement, so simultaneous requests cannot slip past the limit together.
    def self.consume!(site, connection: Connection.new(site))
      return true unless connection.shared?

      limit = monthly_limit
      return false unless limit.positive?

      now = Time.current
      sql = sanitize_sql_array([ <<~SQL.squish, site.id, now.beginning_of_month.to_date, now, now, limit ])
        INSERT INTO ai_writer_usages (site_id, month, requests, created_at, updated_at) VALUES (?, ?, 1, ?, ?)
        ON CONFLICT (site_id, month) DO UPDATE SET requests = ai_writer_usages.requests + 1, updated_at = EXCLUDED.updated_at
        WHERE ai_writer_usages.requests < ? RETURNING requests
      SQL
      connection_pool.with_connection { |db| db.exec_query(sql).any? }
    end

    # Gives one request back when the server's own account, not the site, was the reason it failed.
    def self.refund!(site)
      where(site_id: site.id, month: Time.current.beginning_of_month.to_date).where("requests > 0")
        .update_all([ "requests = requests - 1, updated_at = ?", Time.current ])
    end

    def self.limit_message
      "This site has used its #{monthly_limit} agent requests for the month. They start again on " \
        "#{Time.current.next_month.beginning_of_month.strftime('%-d %B')}. You can keep editing the page yourself."
    end
  end
end
