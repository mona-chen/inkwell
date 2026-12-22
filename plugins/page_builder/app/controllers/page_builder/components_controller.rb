module PageBuilder
  # JSON endpoints for a site's shared components. Same access as the builder itself.
  class ComponentsController < ::ApplicationController
    before_action :authenticate_user!
    before_action :require_builder_access!

    def index
      render json: { components: library.all }
    end

    def update
      component = library.upsert(params[:id], name: params[:name], tree: params[:tree])
      render json: { component: component }
    rescue SiteComponents::Invalid => error
      render json: { error: error.message }, status: :unprocessable_content
    end

    def destroy
      removed = library.destroy(params[:id])
      removed ? head(:no_content) : head(:not_found)
    end

    private

    def library
      @library ||= SiteComponents.new(Current.site)
    end

    def require_builder_access!
      return if current_user&.can_access_admin?(Current.site)

      render json: { error: "Not authorized" }, status: :forbidden
    end
  end
end
