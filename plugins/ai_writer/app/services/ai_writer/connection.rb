module AiWriter
  # Decides which provider, model and key a site's requests use, as one unit.
  #
  # The server can hold one key for every site it hosts (OPENAI_API_KEY). A hosted site's own
  # admins can edit its settings, so that key must never be paired with an address or model
  # they chose: a changed base URL would send it to a stranger. A site therefore gets either
  # its own connection (its key, its address) or the server's (all three from ENV), never a mix.
  # The operator's own site keeps the old behaviour, where settings override ENV one by one.
  class Connection
    def initialize(site)
      @site = site
    end

    def base_url
      url = if operator?
        setting("ai_base_url") || ENV["OPENAI_BASE_URL"].presence
      elsif own_key
        setting("ai_base_url")
      else
        ENV["OPENAI_BASE_URL"].presence
      end
      (url || Client::DEFAULT_BASE_URL).to_s.sub(%r{/+\z}, "")
    end

    def model
      chosen = if operator?
        setting("ai_model") || ENV["OPENAI_MODEL"].presence
      elsif own_key
        setting("ai_model")
      else
        ENV["OPENAI_MODEL"].presence
      end
      chosen || Client::DEFAULT_MODEL
    end

    def api_key
      own_key || ENV["OPENAI_API_KEY"].presence
    end

    # The key a site may pair with an address from its own settings.
    def key_for_own_address
      operator? ? api_key : own_key
    end

    # True when the server's owner pays for this site's requests.
    def shared?
      !operator? && own_key.nil? && api_key.present?
    end

    # The default site, or the only one, belongs to whoever runs the server.
    def operator?
      return @operator if defined?(@operator)

      @operator = (@site.has_attribute?(:is_default) && @site.is_default) || !Site.where.not(id: @site.id).exists?
    end

    private

    def own_key = setting("ai_api_key")
    def setting(key) = @site.setting(key).presence
  end
end
