# frozen_string_literal: true

module Convert
  # Registers the `utm` Liquid data source with the Builder. The resolver reads the current
  # request's utm_* params (or utm[source] style nested params).
  module DataSources
    FIELDS = %w[source medium campaign term content].freeze

    module_function

    def register!(sources)
      sources.merge("utm" => {
        "label" => "UTM parameters",
        "fields" => {
          "source" => "Source",
          "medium" => "Medium",
          "campaign" => "Campaign",
          "term" => "Term",
          "content" => "Content"
        },
        "resolver" => ->(context) { Convert::DataSources.resolve(context) },
        "plugin" => "convert"
      })
    end

    def resolve(context)
      params = context.respond_to?(:request_params) ? context.request_params : nil
      return {} unless params

      FIELDS.each_with_object({}) do |field, result|
        value = read_param(params, "utm_#{field}")
        value = read_nested(params, field) if value.blank?
        result[field] = value.to_s.strip.first(500) if value.present?
      end
    end

    def read_param(params, key)
      if params.respond_to?(:key?)
        return params[key] if params.key?(key)
        return params[key.to_sym] if params.key?(key.to_sym)
      end
      params[key] || params[key.to_sym]
    rescue StandardError
      nil
    end

    def read_nested(params, field)
      nested = read_param(params, "utm")
      return nil unless nested.respond_to?(:[])
      return nested[field] if nested.respond_to?(:key?) && nested.key?(field)
      return nested[field.to_sym] if nested.respond_to?(:key?) && nested.key?(field.to_sym)

      nil
    rescue StandardError
      nil
    end
  end
end
