class CreateConvertSiteLinks < ActiveRecord::Migration[8.1]
  def change
    create_table :convert_site_links do |t|
      t.references :site, null: false, foreign_key: true, index: { unique: true }
      t.string :organisation_id, null: false
      t.string :convert_url
      t.text :convert_api_key
      t.text :site_secret
      t.jsonb :entitlements, null: false, default: {}
      t.string :status, null: false, default: "active"

      t.timestamps
    end

    add_index :convert_site_links, :organisation_id, unique: true
  end
end
