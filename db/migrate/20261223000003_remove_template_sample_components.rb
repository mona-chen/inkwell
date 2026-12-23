# The first page templates shipped with the component library of the site they were designed on, and
# opening a page made from one copied it into that site's library. Remove those samples wherever
# they are untouched and unused; anything a site has since changed or placed stays.
class RemoveTemplateSampleComponents < ActiveRecord::Migration[8.1]
  SAMPLES = %w[cmp_5cvna6mx cmp_7nt7vc9e cmp_8hsut1rq cmp_8lrcxj1z cmp_j18jy22k cmp_x1kjmqu9].freeze

  class Option < ActiveRecord::Base
    self.table_name = "options"
  end

  def up
    Option.where(key: "builder_components").find_each do |option|
      library = option.value.is_a?(Hash) ? option.value["value"] : nil
      next unless library.is_a?(Hash)

      kept = library.reject { |id, entry| SAMPLES.include?(id) && entry["version"].to_i <= 1 && !placed?(id, option.site_id) }
      option.update_columns(value: option.value.merge("value" => kept)) if kept.size < library.size
    end
  end

  def down
  end

  private

  def placed?(id, site_id)
    pattern = connection.quote("%\"componentId\": \"#{id}\"%")
    %w[pages posts].any? do |table|
      connection.select_value(<<~SQL)
        SELECT 1 FROM #{table} WHERE site_id = #{site_id.to_i}
          AND (content::text LIKE #{pattern} OR draft_content::text LIKE #{pattern}) LIMIT 1
      SQL
    end
  end
end
