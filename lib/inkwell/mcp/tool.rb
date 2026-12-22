module Inkwell
  module Mcp
    class Tool
      attr_reader :name, :scope, :schema, :description, :read_only, :capability

      def initialize(name:, scope:, description:, schema:, read_only: false, capability: nil, &handler)
        raise ArgumentError, "Invalid tool name" unless name.match?(/\A[a-zA-Z0-9_.-]{1,128}\z/)
        raise ArgumentError, "Unknown scope" unless AgentCredential::SCOPES.include?(scope)
        @capability = capability&.to_sym
        raise ArgumentError, "Unknown capability" if @capability && !SiteCapabilities::CAPABILITIES.key?(@capability)
        @name, @scope, @description, @schema, @read_only, @handler = name, scope, description, schema.deep_stringify_keys, read_only, handler
        raise ArgumentError, "Tool needs an object schema and handler" unless @schema["type"] == "object" && handler
        # Resolve local refs only. Tool registration must never fetch schema URLs.
        @validator = JSONSchemer.schema(@schema, ref_resolver: ->(_uri) { raise ArgumentError, "External schema references are unsupported" })
      end

      def as_json(*)
        { name: name, description: description, inputSchema: schema, annotations: { readOnlyHint: read_only, destructiveHint: !read_only, openWorldHint: false } }
      end

      # A capability-gated tool is only advertised/invocable on sites where that capability
      # is enabled. Non-read-only tools additionally require the site's :mcp_write
      # capability, so a read-only customer credential cannot mutate anything.
      def available_for?(site)
        return true unless site
        return false if capability && !site.capability?(capability)

        read_only || site.capability?(:mcp_write)
      end

      def call(context, arguments)
        unless @validator.valid?(arguments)
          details = @validator.validate(arguments).first(5).map do |error|
            pointer = error["data_pointer"].presence || "/"
            "#{pointer}: #{error['error'] || error['type']}"
          end
          raise AgentAccess::Error, "Arguments do not match #{name}'s input schema. #{details.join('; ')}".strip
        end
        @handler.call(context, arguments)
      end
    end
  end
end
