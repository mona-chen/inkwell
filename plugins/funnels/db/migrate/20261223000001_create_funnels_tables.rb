class CreateFunnelsTables < ActiveRecord::Migration[8.0]
  def change
    create_table :funnels_funnels do |t|
      t.references :site, null: false, foreign_key: true
      t.string :name, null: false
      t.string :status, null: false, default: "draft" # draft | live
      t.timestamps
    end
    add_index :funnels_funnels, [:site_id, :name]

    create_table :funnels_steps do |t|
      t.references :funnel, null: false, foreign_key: { to_table: :funnels_funnels, on_delete: :cascade }
      t.references :page, null: false, foreign_key: { on_delete: :cascade }, index: { unique: true }
      t.string :name, null: false
      t.string :kind, null: false, default: "landing" # landing | optin | sales | checkout | upsell | thank_you
      t.integer :position, null: false
      t.timestamps
    end
    add_index :funnels_steps, [:funnel_id, :position]

    # One row per visitor per step: the first time they reached it, and whether they went on
    # (submitted a form or used the step's call to action).
    create_table :funnels_visits do |t|
      t.references :funnel, null: false, foreign_key: { to_table: :funnels_funnels, on_delete: :cascade }
      t.references :step, null: false, foreign_key: { to_table: :funnels_steps, on_delete: :cascade }, index: false
      t.string :visitor_token, null: false, limit: 32
      t.datetime :converted_at
      t.timestamps
    end
    add_index :funnels_visits, [:step_id, :visitor_token], unique: true
    add_index :funnels_visits, [:funnel_id, :created_at]
  end
end
