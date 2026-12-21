# frozen_string_literal: true

module PageBuilder
  class ContentRenderer
    # Exposes only the allow-listed, read-only field paths supplied by PageBuilder::DataSources.
    # Unknown fields (including model methods such as `destroy` or associations such as
    # `users`) resolve to nil so Liquid renders nothing instead of invoking Ruby.
    class FieldsDrop < Liquid::Drop
      def self.tree_for(fields)
        tree = {}
        Array(fields).each do |path|
          parts = path.to_s.split(".")
          node = tree
          parts.each_with_index do |part, index|
            if index == parts.length - 1
              node[part] = true unless node[part].is_a?(Hash)
            else
              node[part] = {} unless node[part].is_a?(Hash)
              node = node[part]
            end
          end
        end
        tree
      end

      def self.value_for(record, field)
        return nil if record.nil?

        if record.is_a?(::Site) && field == "tagline"
          record.setting("tagline").to_s
        elsif record.is_a?(Hash)
          record.key?(field) ? record[field] : record[field.to_sym]
        elsif record.respond_to?(field)
          record.public_send(field)
        end
      end

      def initialize(record, tree)
        super()
        @record = record
        @tree = tree
      end

      def liquid_method_missing(name)
        node = @tree[name.to_s]
        return nil unless node
        return nil unless @record

        value = self.class.value_for(@record, name.to_s)
        node == true ? value : self.class.new(value, node)
      end
    end
  end
end
