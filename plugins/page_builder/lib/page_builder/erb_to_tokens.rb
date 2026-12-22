# frozen_string_literal: true

module PageBuilder
  # Migration-only reverse map for content saved by the retired ErbConverter. It converts
  # stored ERB back to Inkwell `{{ }}` tokens so the Liquid renderer can render it. Nothing
  # at request time should call this.
  class ErbToTokens
    LEGACY_SCOPES_BY_RESOLVER = {
      author_posts: "@posts",
      site_posts: "Current.site.posts.published",
      site_pages: "Current.site.pages.published"
    }.freeze

    BLOCKS_PATTERN = /<%\s*=\s*render_block_content\(\s*@(?:page|post)\s*\)\s*%>/
    LOOP_END_PATTERN = /<%\s*end\s*%>/

    class << self
      # Returns [converted_text, has_unmatched_erb].
      def convert(text)
        out = text.to_s.dup
        out.gsub!(BLOCKS_PATTERN, "{{ blocks }}")
        convert_loops!(out)

        out.gsub!(/<%\s*=\s*Current\.site\.([a-zA-Z_]\w*(?:\.[a-zA-Z_]\w*)*)\s*%>/) do
          "{{ site.#{Regexp.last_match(1)} }}"
        end
        out.gsub!(/<%\s*=\s*@(?:page|post)\.([a-zA-Z_]\w*(?:\.[a-zA-Z_]\w*)*)\s*%>/) do
          "{{ page.#{Regexp.last_match(1)} }}"
        end
        out.gsub!(/<%\s*=\s*([a-zA-Z_]\w*)\.([a-zA-Z_]\w*(?:\.[a-zA-Z_]\w*)*)\s*%>/) do
          source = Regexp.last_match(1)
          source == "Current" ? Regexp.last_match(0) : "{{ #{source}.#{Regexp.last_match(2)} }}"
        end

        [ out, out.include?("<%") ]
      end

      # Converts stored Builder content across the database. Page/Post `content` and
      # `draft_content` page_builder blocks store html/custom_css/custom_js; builder
      # workspaces store customCss/customJs in their shared document. Theme part overrides
      # (and their revisions) and editable region data are scanned too in case an older
      # theme-editor path ever stored converted tokens there.
      def migrate!(apply: false)
        report = { dry_run: !apply, scanned: 0, changed: 0, unmatched: [], changes: [] }

        migrate_records(Page, report, apply: apply)
        migrate_records(Post, report, apply: apply)
        migrate_workspaces(report, apply: apply)
        migrate_theme_parts(report, apply: apply)
        migrate_theme_regions(report, apply: apply)

        report
      end

      private

      # Converts loop openers only when every opener has a matching `<% end %>`; otherwise
      # leaves the loop as ERB text and lets the caller report the remaining `<%` for manual
      # review instead of emitting a half-converted loop.
      def convert_loops!(out)
        scopes = legacy_loop_scopes
        return if scopes.empty?

        converted_opens = 0
        converted = out.dup
        scopes.each do |scope, info|
          pattern = /<%\s*#{Regexp.escape(scope)}(?:\.limit\((\d+)\))?\.each\s+do\s+\|#{Regexp.escape(info[:var])}\|\s*%>/
          converted.gsub!(pattern) do
            converted_opens += 1
            limit = Regexp.last_match(1)
            "{{ loop #{info[:name]}#{limit ? ":#{limit}" : ""} }}"
          end
        end
        return unless converted_opens.positive?
        return unless converted.scan(LOOP_END_PATTERN).size == converted_opens

        out.replace(converted.gsub(LOOP_END_PATTERN, "{{ /loop }}"))
      end

      def migrate_records(klass, report, apply:)
        klass.find_each do |record|
          report[:scanned] += 1
          updates = {}
          %w[content draft_content].each do |attribute|
            blocks = record.public_send(attribute)
            next unless blocks.is_a?(Array)

            new_blocks, changed, leftover = convert_blocks(blocks)
            if changed
              updates[attribute] = new_blocks
              report[:changes] << { "type" => klass.name, "id" => record.id, "field" => attribute }
            end
            report[:unmatched] << { "type" => klass.name, "id" => record.id, "field" => attribute } if leftover
          end
          next if updates.empty?

          report[:changed] += 1
          record.update_columns(updates) if apply
        end
      end

      def migrate_workspaces(report, apply:)
        return unless defined?(PageBuilder::Workspace)

        PageBuilder::Workspace.find_each do |workspace|
          report[:scanned] += 1
          document = workspace.document
          next unless document.is_a?(Hash)

          updates = {}
          %w[customCss customJs].each do |key|
            next unless document.key?(key)

            converted, leftover = convert(document[key])
            report[:unmatched] << { "type" => "Workspace", "id" => workspace.id, "field" => key } if leftover
            next if converted == document[key]

            updates[key] = converted
            report[:changes] << { "type" => "Workspace", "id" => workspace.id, "field" => key }
          end
          next if updates.empty?

          report[:changed] += 1
          workspace.update_columns(document: document.merge(updates)) if apply
        end
      end

      def migrate_theme_parts(report, apply:)
        %w[ThemePartOverride ThemePartRevision].each do |type|
          next unless Object.const_defined?(type)

          klass = type.constantize
          klass.find_each do |record|
            report[:scanned] += 1
            converted, leftover = convert(record.body)
            report[:unmatched] << { "type" => type, "id" => record.id, "field" => "body" } if leftover
            next if converted == record.body

            report[:changes] << { "type" => type, "id" => record.id, "field" => "body" }
            report[:changed] += 1
            record.update_columns(body: converted) if apply
          end
        end
      end

      def migrate_theme_regions(report, apply:)
        return unless defined?(ThemeRegionOverride)

        ThemeRegionOverride.find_each do |record|
          report[:scanned] += 1
          converted, changed, leftover = convert_data(record.data)
          report[:unmatched] << { "type" => "ThemeRegionOverride", "id" => record.id, "field" => "data" } if leftover
          next unless changed

          report[:changes] << { "type" => "ThemeRegionOverride", "id" => record.id, "field" => "data" }
          report[:changed] += 1
          record.update_columns(data: converted) if apply
        end
      end

      def convert_data(value)
        case value
        when Hash
          changed = false
          leftover = false
          converted = value.each_with_object({}) do |(key, child), memo|
            new_child, child_changed, child_leftover = convert_data(child)
            changed ||= child_changed
            leftover ||= child_leftover
            memo[key] = new_child
          end
          [ converted, changed, leftover ]
        when Array
          changed = false
          leftover = false
          converted = value.map do |child|
            new_child, child_changed, child_leftover = convert_data(child)
            changed ||= child_changed
            leftover ||= child_leftover
            new_child
          end
          [ converted, changed, leftover ]
        when String
          converted, leftover = convert(value)
          [ converted, converted != value, leftover ]
        else
          [ value, false, false ]
        end
      end

      def convert_blocks(blocks)
        changed = false
        leftover = false
        converted = blocks.map do |block|
          next block unless block.is_a?(Hash) && block["type"] == "page_builder"

          data = block["data"]
          next block unless data.is_a?(Hash)

          new_data = data.dup
          %w[html custom_css custom_js].each do |key|
            next unless new_data.key?(key)

            result, remaining = convert(new_data[key])
            leftover ||= remaining
            next if result == new_data[key]

            new_data[key] = result
            changed = true
          end
          block.merge("data" => new_data)
        end
        [ converted, changed, leftover ]
      end

      def legacy_loop_scopes
        DataSources.loop_sources.filter_map do |name, definition|
          scope = definition["legacy_scope"] || definition[:legacy_scope] ||
                  definition["scope"] || definition[:scope]
          resolver = definition["resolver"] || definition[:resolver]
          scope ||= LEGACY_SCOPES_BY_RESOLVER[resolver] if resolver.is_a?(Symbol)
          next unless scope.present?

          variable = (definition["var"] || definition[:var] || "item").to_s
          variable = "item" unless variable.match?(/\A[a-zA-Z_]\w*\z/)
          [ scope.to_s, { name: name.to_s, var: variable } ]
        end.sort_by { |scope, _| -scope.length }.to_h
      end
    end
  end
end
