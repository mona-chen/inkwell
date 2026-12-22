Funnels::Engine.routes.draw do
  post "track" => "track#create", as: :track
  resources :funnels, path: "", only: [:index, :show, :create, :update, :destroy] do
    resources :steps, only: [:create, :update, :destroy] do
      patch :move, on: :member
    end
  end
end
