class CreateAiWriterUsages < ActiveRecord::Migration[8.0]
  def change
    create_table :ai_writer_usages do |t|
      t.references :site, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.date :month, null: false
      t.integer :requests, null: false, default: 0
      t.timestamps
    end
    add_index :ai_writer_usages, [ :site_id, :month ], unique: true
  end
end
