class AddCapabilityTierToSites < ActiveRecord::Migration[8.1]
  def change
    add_column :sites, :capability_tier, :string, default: "trusted", null: false
  end
end
