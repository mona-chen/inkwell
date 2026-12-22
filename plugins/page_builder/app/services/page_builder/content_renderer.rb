# frozen_string_literal: true

module PageBuilder
  # Renders author-stored Builder content (html, custom_css, custom_js) with Liquid. Stored
  # content is never evaluated as Ruby: Inkwell's `{{ source.field }}`, `{{ loop name:n }}`
  # and `{{ blocks }}` tokens are translated to Liquid, and variables are Liquid Drops that
  # expose only the fields listed in PageBuilder::DataSources.
  #
  # Security contract:
  #   - Liquid runs in a strict environment (strict parser, strict filters) with only safe
  #     tags — `include`, `render` and filesystem access are not registered.
  #   - Drops never call arbitrary Ruby methods: only allow-listed field names from
  #     DataSources are readable. Unknown variables render empty (Liquid's default when
  #     strict_variables is off); unknown loop tokens are emitted verbatim as inert text.
  #   - Loop sources resolve through code-owned symbols (DataSources::LOOP_RESOLVERS) or a
  #     plugin-supplied callable — never through eval/instance_eval/send of registry strings.
  #   - Literal `<%` / `%>` / `<%= ... %>` in stored content is plain text to Liquid and is
  #     emitted inert; if Liquid fails for any reason the raw stored content is returned and
  #     the error is logged (a content error never 500s the page).
  class ContentRenderer
    BLOCKS_VARIABLE = "__ink_blocks"
    LITERAL_PREFIX = "__ink_literal_"

    # Tags available to stored content. Deliberately excludes `include` and `render`.
    SAFE_TAGS = %w[assign break capture case comment continue cycle decrement doc echo for if ifchanged increment raw tablerow unless #].freeze

    RESOURCE_LIMITS = {
      render_length_limit: 8.megabytes,
      render_score_limit: 1_000_000,
      assign_score_limit: 1_000_000
    }.freeze

    ENVIRONMENT = Liquid::Environment.build do |environment|
      environment.error_mode = :strict
      environment.tags = Liquid::Environment.default.tags.slice(*SAFE_TAGS)
      environment.default_resource_limits = RESOURCE_LIMITS
      environment.exception_renderer = Liquid::RAISE_EXCEPTION_LAMBDA
    end

    CORE_SOURCES = %w[site page post author].freeze
    LOOP_OPEN = /\Aloop\s+([a-zA-Z_]\w*)(?::(\d+))?\z/
    LOOP_CLOSE = %r{\A/\s*loop\z}
    MAX_LOOP_LIMIT = 100

    class << self
      def render(content, record: nil, view_context: nil, locals: {}, site: nil)
        new(content, record: record, view_context: view_context, locals: locals, site: site).render
      end
    end

    attr_reader :record, :view_context, :locals

    def initialize(content, record: nil, view_context: nil, locals: {}, site: nil)
      @content = content.to_s
      @record = record
      @view_context = view_context
      @locals = locals || {}
      @site_arg = site
      @loop_names = []
      @uses_blocks = false
      @literal_tokens = []
    end

    def render
      return +"" if @content.empty?

      source = translate(@content)
      template = Liquid::Template.parse(source, environment: ENVIRONMENT)
      template.render!(assigns, strict_variables: false, strict_filters: true).to_s
    rescue StandardError => error
      Rails.logger.warn(
        "[PageBuilder::ContentRenderer] #{error.class}: #{error.message} " \
        "(record=#{record_label}) — rendering raw stored content"
      )
      @content
    end

    # ---- context readers used by DataSources loop resolvers ----

    def current_item
      return @current_item if defined?(@current_item)

      @current_item = local_value(:page) || local_value(:post) ||
                      view_context_value(:@page) || view_context_value(:@post) ||
                      record
    end

    def site
      return @site if defined?(@site)

      @site = @site_arg || Current.site || record.try(:site) || current_item.try(:site)
    end

    def post
      return @post_record if defined?(@post_record)

      candidate = local_value(:post) || view_context_value(:@post)
      candidate ||= current_item if current_item.is_a?(::Post)
      @post_record = candidate
    end

    def author
      return @author_record if defined?(@author_record)

      candidate = local_value(:author) || view_context_value(:@author)
      candidate ||= post.author if post.respond_to?(:author)
      candidate ||= current_item.author if current_item.respond_to?(:author)
      @author_record = candidate
    end

    def posts_for_author
      scoped = local_value(:posts) || view_context_value(:@posts)
      return scoped if scoped.present?
      return [] unless author && site

      site.posts.published.where(author: author).order(published_at: :desc).to_a
    end

    # Request params for data sources that resolve from the current request (e.g. UTM
    # parameters). Nil outside a request (serializers, background renders).
    def request_params
      return @request_params if defined?(@request_params)

      @request_params = begin
        request = view_context.request if view_context.respond_to?(:request)
        if request.nil? && view_context.respond_to?(:controller)
          controller = view_context.controller
          request = controller.request if controller.respond_to?(:request)
        end
        request&.params
      rescue StandardError
        nil
      end
    end

    private

    def loop_definitions
      @loop_definitions ||= DataSources.loop_sources
    end

    # Translate Inkwell token syntax to Liquid. Only known loop tags and `{{ blocks }}` are
    # rewritten; plain `{{ source.field }}` tokens are already valid Liquid variables and are
    # resolved through Drops. Unmatched/unknown loop tags are swapped for a literal variable
    # placeholder so they display verbatim without being parsed as Liquid expressions.
    def translate(content)
      depth = 0
      content.gsub(/\{\{.*?\}\}/m) do |token|
        inner = token[2..-3].to_s.strip
        if (match = LOOP_OPEN.match(inner))
          name = match[1]
          definition = loop_definitions[name]
          if definition
            depth += 1
            @loop_names << name unless @loop_names.include?(name)
            limit = match[2] ? " limit:#{match[2].to_i.clamp(0, MAX_LOOP_LIMIT)}" : ""
            "{% for #{loop_variable(definition)} in #{collection_variable(name)}#{limit} %}"
          else
            literal_token(token)
          end
        elsif LOOP_CLOSE.match?(inner)
          if depth.positive?
            depth -= 1
            "{% endfor %}"
          else
            literal_token(token)
          end
        elsif inner == "blocks"
          @uses_blocks = true
          "{{ #{BLOCKS_VARIABLE} }}"
        else
          token
        end
      end
    end

    def literal_token(token)
      index = @literal_tokens.size
      @literal_tokens << token
      "{{ #{LITERAL_PREFIX}#{index} }}"
    end

    def loop_variable(definition)
      variable = (definition["var"] || definition[:var] || "item").to_s
      variable.match?(/\A[a-zA-Z_]\w*\z/) ? variable : "item"
    end

    def collection_variable(name)
      "__ink_loop_#{name}"
    end

    def assigns
      values = {
        "site" => site ? SiteDrop.new(site) : nil,
        "page" => drop_for(current_item, "page"),
        "post" => drop_for(post, "post"),
        "author" => drop_for(author, "author")
      }
      extra_sources.each do |name, definition|
        source_record = source_record_for(name, definition)
        fields = definition["fields"] || definition[:fields] || {}
        values[name] = FieldsDrop.new(source_record, FieldsDrop.tree_for(fields.keys)) if source_record
      end
      @loop_names.each do |name|
        values[collection_variable(name)] = loop_items(name, loop_definitions[name])
      end
      @literal_tokens.each_with_index do |token, index|
        values["#{LITERAL_PREFIX}#{index}"] = token
      end
      values[BLOCKS_VARIABLE] = blocks_html if @uses_blocks
      values
    end

    def extra_sources
      DataSources.sources.reject { |name, _| CORE_SOURCES.include?(name) }
    end

    def source_record_for(name, definition)
      record = local_value(name)
      return record unless record.nil?

      resolver = definition["resolver"] || definition[:resolver]
      return nil unless resolver.respond_to?(:call)

      resolver.arity.zero? ? resolver.call : resolver.call(self)
    rescue StandardError => error
      Rails.logger.warn("[PageBuilder::ContentRenderer] data source #{name} resolver failed: #{error.class}: #{error.message}")
      nil
    end

    def drop_for(source_record, source_name)
      return nil unless source_record

      fields = fields_for(source_name)
      FieldsDrop.new(source_record, FieldsDrop.tree_for(fields.keys))
    end

    def loop_items(name, definition)
      return [] unless definition

      items = resolve_loop(name, definition)
      items = items.to_a if !items.is_a?(Array) && items.respond_to?(:to_a)
      tree = loop_item_tree(definition)
      Array(items).map { |item| FieldsDrop.new(item, tree) }
    end

    def loop_item_tree(definition)
      variable = loop_variable(definition)
      fields = fields_for(variable)
      FieldsDrop.tree_for(fields.keys)
    end

    def fields_for(source_name)
      definition = DataSources.sources[source_name]
      definition.is_a?(Hash) ? (definition["fields"] || definition[:fields] || {}) : {}
    end

    def resolve_loop(name, definition)
      resolver = definition["resolver"] || definition[:resolver]
      case resolver
      when Symbol
        callable = DataSources::LOOP_RESOLVERS[resolver]
        unless callable
          Rails.logger.warn("[PageBuilder::ContentRenderer] unknown loop resolver #{resolver.inspect} for #{name}")
          return []
        end
        callable.call(self)
      when nil
        []
      else
        unless resolver.respond_to?(:call)
          Rails.logger.warn("[PageBuilder::ContentRenderer] loop #{name} has a non-callable resolver; skipping")
          return []
        end
        resolver.arity.zero? ? resolver.call : resolver.call(self)
      end
    end

    def blocks_html
      return @blocks_html if defined?(@blocks_html)

      item = current_item
      @blocks_html = if item&.respond_to?(:content_blocks) && view_context
        blocks = Array(item.content_blocks).reject { |block| block["type"] == "page_builder" }
        blocks.empty? ? "" : BlockRenderer.render(blocks, view_context).to_s
      else
        ""
      end
    end

    def local_value(name)
      return locals[name] if locals.key?(name)
      return locals[name.to_sym] if locals.key?(name.to_sym)

      nil
    end

    def view_context_value(ivar)
      view_context&.instance_variable_get(ivar)
    end

    def record_label
      record ? "#{record.class.name}##{record.id}" : "none"
    end
  end
end
