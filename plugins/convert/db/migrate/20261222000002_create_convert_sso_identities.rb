# frozen_string_literal: true

class CreateConvertSsoIdentities < ActiveRecord::Migration[8.1]
  def change
    create_table :convert_sso_identities do |t|
      t.references :site, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.references :user, null: false, foreign_key: { on_delete: :cascade }
      t.string :email, null: false

      t.timestamps
    end

    add_index :convert_sso_identities, [ :site_id, :email ], unique: true
  end
end
