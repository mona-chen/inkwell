module PageBuilder
  # A site's shared builder components (see app/builder/src/core/components.js). Each component's
  # main design is stored once per site; every page that places a copy picks up a newer design the
  # next time it is opened in the builder. Versions only go up, so a page can tell its copies are
  # out of date.
  class SiteComponents
    SETTING_KEY = "builder_components".freeze
    MAX_COMPONENTS = 200
    MAX_TREE_BYTES = 256.kilobytes
    MAX_DEPTH = 40
    ID_FORMAT = /\Acmp_[a-z0-9]{4,32}\z/

    class Invalid < StandardError; end

    def initialize(site)
      @site = site
    end

    def all
      stored.values.sort_by { |entry| entry["name"].to_s.downcase }
    end

    def find(id)
      stored[id.to_s]
    end

    def upsert(id, name:, tree:)
      id = id.to_s
      raise Invalid, "That component id is not valid." unless ID_FORMAT.match?(id)

      name = name.to_s.strip.first(80)
      raise Invalid, "A component needs a name." if name.blank?

      tree = normalize_tree(tree)
      @site.with_lock do
        components = stored
        raise Invalid, "This site already has #{MAX_COMPONENTS} components." if !components.key?(id) && components.size >= MAX_COMPONENTS

        version = components.dig(id, "version").to_i + 1
        components[id] = { "id" => id, "name" => name, "tree" => tree, "version" => version, "updated_at" => Time.current.iso8601 }
        @site.set_setting!(SETTING_KEY, components)
        components[id]
      end
    end

    def destroy(id)
      @site.with_lock do
        components = stored
        removed = components.delete(id.to_s)
        @site.set_setting!(SETTING_KEY, components) if removed
        removed
      end
    end

    private

    def stored
      value = @site.setting(SETTING_KEY, {})
      value.is_a?(Hash) ? value.deep_dup : {}
    end

    def normalize_tree(tree)
      tree = tree.respond_to?(:to_unsafe_h) ? tree.to_unsafe_h : tree
      tree = tree.to_h if tree.respond_to?(:to_h) && !tree.is_a?(Hash)
      raise Invalid, "A component needs a layer to reuse." unless tree.is_a?(Hash) && tree["type"].is_a?(String)

      tree = JSON.parse(tree.to_json)
      raise Invalid, "This component is too large to save." if tree.to_json.bytesize > MAX_TREE_BYTES
      raise Invalid, "This component is nested too deeply." if depth(tree) > MAX_DEPTH

      tree.delete("id")
      tree
    end

    def depth(node, level = 1)
      children = node.is_a?(Hash) ? Array(node["children"]) : []
      return level if children.empty? || level > MAX_DEPTH

      children.map { |child| depth(child, level + 1) }.max
    end
  end
end
