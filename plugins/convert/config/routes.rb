Convert::Engine.routes.draw do
  get "sso" => "sso#show", as: :sso
  post "events" => "events#create", as: :events
  get "forms" => "forms#index", as: :forms
  get "settings" => "settings#show", as: :settings

  namespace :api do
    post "sites" => "sites#create", as: :sites
    put "sites/:site_id/entitlements" => "sites#update_entitlements", as: :site_entitlements
    put "sites/:site_id/status" => "sites#update_status", as: :site_status
    post "sites/:site_id/rotate" => "sites#rotate", as: :site_rotate
    post "sites/:site_id/pages" => "pages#index", as: :site_pages
    post "sites/:site_id/funnels" => "funnels#index", as: :site_funnels
  end
end
