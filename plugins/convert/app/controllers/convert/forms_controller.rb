# frozen_string_literal: true

module Convert
  # GET /convert/forms — the site's Convert forms, for the Builder's form picker.
  class FormsController < Admin::BaseController
    def index
      link = Current.site&.convert_site_link
      return render json: { ok: false }, status: :not_found unless link&.active?

      result = Convert::FormsClient.list(link)
      return render json: { ok: false }, status: :bad_gateway unless result

      render json: { ok: true, **result }
    end
  end
end
