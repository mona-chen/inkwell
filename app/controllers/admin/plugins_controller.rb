module Admin
  class PluginsController < BaseController
    require_admin_capability! :manage_plugins, :manage_site

    before_action :require_super_admin!
    require_site_capability! :plugin_management, only: %i[activate deactivate]

    def index
      @plugins = InstalledPlugin.order(:name)
      render Admin::PluginsPage.new(plugins: @plugins)
    end

    def activate
      Inkwell::PluginManager.activate!(params[:id])
      redirect_to admin_plugins_path, notice: "Plugin activated."
    end

    def deactivate
      Inkwell::PluginManager.deactivate!(params[:id])
      redirect_to admin_plugins_path, notice: "Plugin deactivated."
    end

    private

    def require_super_admin!
      unless current_user.admin?
        redirect_to admin_root_path, alert: "Only platform admins can manage plugins."
      end
    end
  end
end
