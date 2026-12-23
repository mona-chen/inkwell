# This file is auto-generated from the current state of the database. Instead
# of editing this file, please use the migrations feature of Active Record to
# incrementally modify your database, and then regenerate this schema definition.
#
# This file is the source Rails uses to define your schema when running `bin/rails
# db:schema:load`. When creating a new database, `bin/rails db:schema:load` tends to
# be faster and is potentially less error prone than running all of your
# migrations from scratch. Old migrations may fail to apply correctly if those
# migrations use external dependencies or application code.
#
# It's strongly recommended that you check this file into your version control system.

ActiveRecord::Schema[8.1].define(version: 2026_12_23_000003) do
  # These are extensions that must be enabled in order to support this database
  enable_extension "pg_catalog.plpgsql"

  create_table "action_mailbox_inbound_emails", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.string "message_checksum", null: false
    t.string "message_id", null: false
    t.integer "status", default: 0, null: false
    t.datetime "updated_at", null: false
    t.index ["message_id", "message_checksum"], name: "index_action_mailbox_inbound_emails_uniqueness", unique: true
  end

  create_table "action_text_rich_texts", force: :cascade do |t|
    t.text "body"
    t.datetime "created_at", null: false
    t.string "name", null: false
    t.bigint "record_id", null: false
    t.string "record_type", null: false
    t.datetime "updated_at", null: false
    t.index ["record_type", "record_id", "name"], name: "index_action_text_rich_texts_uniqueness", unique: true
  end

  create_table "active_storage_attachments", force: :cascade do |t|
    t.bigint "blob_id", null: false
    t.datetime "created_at", null: false
    t.string "name", null: false
    t.bigint "record_id", null: false
    t.string "record_type", null: false
    t.index ["blob_id"], name: "index_active_storage_attachments_on_blob_id"
    t.index ["record_type", "record_id", "name", "blob_id"], name: "index_active_storage_attachments_uniqueness", unique: true
  end

  create_table "active_storage_blobs", force: :cascade do |t|
    t.bigint "byte_size", null: false
    t.string "checksum"
    t.string "content_type"
    t.datetime "created_at", null: false
    t.string "filename", null: false
    t.string "key", null: false
    t.text "metadata"
    t.string "service_name", null: false
    t.index ["key"], name: "index_active_storage_blobs_on_key", unique: true
  end

  create_table "active_storage_variant_records", force: :cascade do |t|
    t.bigint "blob_id", null: false
    t.string "variation_digest", null: false
    t.index ["blob_id", "variation_digest"], name: "index_active_storage_variant_records_uniqueness", unique: true
  end

  create_table "agent_activities", force: :cascade do |t|
    t.jsonb "after_state", default: {}, null: false
    t.bigint "agent_credential_id"
    t.string "arguments_digest"
    t.jsonb "before_state", default: {}, null: false
    t.datetime "created_at", null: false
    t.string "error_code"
    t.bigint "site_id", null: false
    t.string "status", null: false
    t.string "tool", null: false
    t.datetime "updated_at", null: false
    t.index ["agent_credential_id"], name: "index_agent_activities_on_agent_credential_id"
    t.index ["site_id"], name: "index_agent_activities_on_site_id"
  end

  create_table "agent_credentials", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.datetime "expires_at", null: false
    t.datetime "last_used_at"
    t.string "name", null: false
    t.datetime "revoked_at"
    t.jsonb "scopes", default: [], null: false
    t.bigint "site_id", null: false
    t.string "token_digest", null: false
    t.string "token_prefix", null: false
    t.datetime "updated_at", null: false
    t.bigint "user_id", null: false
    t.index ["site_id"], name: "index_agent_credentials_on_site_id"
    t.index ["token_digest"], name: "index_agent_credentials_on_token_digest", unique: true
    t.index ["user_id"], name: "index_agent_credentials_on_user_id"
  end

  create_table "ai_writer_usages", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.date "month", null: false
    t.integer "requests", default: 0, null: false
    t.bigint "site_id", null: false
    t.datetime "updated_at", null: false
    t.index ["site_id", "month"], name: "index_ai_writer_usages_on_site_id_and_month", unique: true
  end

  create_table "api_tokens", force: :cascade do |t|
    t.boolean "active", default: true, null: false
    t.datetime "created_at", null: false
    t.datetime "last_used_at"
    t.string "name", null: false
    t.bigint "site_id", null: false
    t.string "token", null: false
    t.datetime "updated_at", null: false
    t.index ["site_id"], name: "index_api_tokens_on_site_id"
    t.index ["token"], name: "index_api_tokens_on_token", unique: true
  end

  create_table "builder_workspaces", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.jsonb "document", default: {}, null: false
    t.jsonb "participants", default: {}, null: false
    t.bigint "record_id", null: false
    t.string "record_type", null: false
    t.bigint "revision", default: 0, null: false
    t.bigint "site_id", null: false
    t.jsonb "threads", default: [], null: false
    t.datetime "updated_at", null: false
    t.index ["site_id", "record_type", "record_id"], name: "index_builder_workspaces_on_record", unique: true
    t.index ["site_id"], name: "index_builder_workspaces_on_site_id"
  end

  create_table "comments", force: :cascade do |t|
    t.string "ancestry"
    t.text "body", null: false
    t.datetime "created_at", null: false
    t.string "guest_email"
    t.string "guest_name"
    t.bigint "post_id", null: false
    t.string "status", default: "pending", null: false
    t.datetime "updated_at", null: false
    t.bigint "user_id"
    t.index ["ancestry"], name: "index_comments_on_ancestry"
    t.index ["post_id"], name: "index_comments_on_post_id"
    t.index ["status"], name: "index_comments_on_status"
    t.index ["user_id"], name: "index_comments_on_user_id"
  end

  create_table "contact_form_messages", force: :cascade do |t|
    t.text "body", null: false
    t.datetime "created_at", null: false
    t.string "email", null: false
    t.string "name", null: false
    t.boolean "read", default: false, null: false
    t.bigint "site_id", null: false
    t.datetime "updated_at", null: false
    t.index ["site_id"], name: "index_contact_form_messages_on_site_id"
  end

  create_table "convert_site_links", force: :cascade do |t|
    t.text "convert_api_key"
    t.string "convert_url"
    t.datetime "created_at", null: false
    t.jsonb "entitlements", default: {}, null: false
    t.string "organisation_id", null: false
    t.bigint "site_id", null: false
    t.text "site_secret"
    t.string "status", default: "active", null: false
    t.datetime "updated_at", null: false
    t.index ["organisation_id"], name: "index_convert_site_links_on_organisation_id", unique: true
    t.index ["site_id"], name: "index_convert_site_links_on_site_id", unique: true
  end

  create_table "convert_sso_identities", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.string "email", null: false
    t.bigint "site_id", null: false
    t.datetime "updated_at", null: false
    t.bigint "user_id", null: false
    t.index ["site_id", "email"], name: "index_convert_sso_identities_on_site_id_and_email", unique: true
    t.index ["user_id"], name: "index_convert_sso_identities_on_user_id"
  end

  create_table "funnels_funnels", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.string "name", null: false
    t.bigint "site_id", null: false
    t.string "status", default: "draft", null: false
    t.datetime "updated_at", null: false
    t.index ["site_id", "name"], name: "index_funnels_funnels_on_site_id_and_name"
    t.index ["site_id"], name: "index_funnels_funnels_on_site_id"
  end

  create_table "funnels_steps", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.bigint "funnel_id", null: false
    t.string "kind", default: "landing", null: false
    t.string "name", null: false
    t.bigint "page_id", null: false
    t.integer "position", null: false
    t.datetime "updated_at", null: false
    t.index ["funnel_id", "position"], name: "index_funnels_steps_on_funnel_id_and_position"
    t.index ["funnel_id"], name: "index_funnels_steps_on_funnel_id"
    t.index ["page_id"], name: "index_funnels_steps_on_page_id", unique: true
  end

  create_table "funnels_visits", force: :cascade do |t|
    t.datetime "converted_at"
    t.datetime "created_at", null: false
    t.bigint "funnel_id", null: false
    t.bigint "step_id", null: false
    t.datetime "updated_at", null: false
    t.string "visitor_token", limit: 32, null: false
    t.index ["funnel_id", "created_at"], name: "index_funnels_visits_on_funnel_id_and_created_at"
    t.index ["funnel_id"], name: "index_funnels_visits_on_funnel_id"
    t.index ["step_id", "visitor_token"], name: "index_funnels_visits_on_step_id_and_visitor_token", unique: true
  end

  create_table "github_app_connections", force: :cascade do |t|
    t.string "account_login"
    t.bigint "app_id", null: false
    t.string "client_id", null: false
    t.datetime "created_at", null: false
    t.text "credentials_ciphertext", null: false
    t.bigint "installation_id"
    t.string "public_url", null: false
    t.jsonb "repositories", default: [], null: false
    t.bigint "site_id", null: false
    t.string "slug", null: false
    t.datetime "synced_at"
    t.datetime "updated_at", null: false
    t.bigint "user_id", null: false
    t.index ["app_id"], name: "index_github_app_connections_on_app_id", unique: true
    t.index ["site_id"], name: "index_github_app_connections_on_site_id", unique: true
    t.index ["user_id"], name: "index_github_app_connections_on_user_id"
  end

  create_table "installed_plugins", force: :cascade do |t|
    t.boolean "active", default: false, null: false
    t.datetime "created_at", null: false
    t.string "name", null: false
    t.jsonb "settings", default: {}, null: false
    t.string "slug", null: false
    t.datetime "updated_at", null: false
    t.string "version"
    t.index ["slug"], name: "index_installed_plugins_on_slug", unique: true
  end

  create_table "live_plugin_releases", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.string "digest", null: false
    t.bigint "live_plugin_id", null: false
    t.jsonb "manifest", default: {}, null: false
    t.datetime "updated_at", null: false
    t.index ["live_plugin_id"], name: "index_live_plugin_releases_on_live_plugin_id"
  end

  create_table "live_plugins", force: :cascade do |t|
    t.bigint "active_release_id"
    t.datetime "created_at", null: false
    t.jsonb "settings", default: {}, null: false
    t.bigint "site_id", null: false
    t.string "slug", null: false
    t.datetime "updated_at", null: false
    t.index ["site_id", "slug"], name: "index_live_plugins_on_site_id_and_slug", unique: true
    t.index ["site_id"], name: "index_live_plugins_on_site_id"
  end

  create_table "media_items", force: :cascade do |t|
    t.string "alt_text"
    t.string "caption"
    t.datetime "created_at", null: false
    t.string "credit"
    t.string "credit_url"
    t.string "license"
    t.string "provider"
    t.bigint "site_id", null: false
    t.string "source_url"
    t.datetime "updated_at", null: false
    t.bigint "uploaded_by_id", null: false
    t.index ["provider"], name: "index_media_items_on_provider"
    t.index ["site_id"], name: "index_media_items_on_site_id"
    t.index ["uploaded_by_id"], name: "index_media_items_on_uploaded_by_id"
  end

  create_table "menu_items", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.string "label", null: false
    t.bigint "linkable_id"
    t.string "linkable_type"
    t.bigint "menu_id", null: false
    t.bigint "parent_id"
    t.integer "position", default: 0, null: false
    t.datetime "updated_at", null: false
    t.string "url"
    t.index ["linkable_type", "linkable_id"], name: "index_menu_items_on_linkable"
    t.index ["menu_id", "position"], name: "index_menu_items_on_menu_id_and_position"
    t.index ["menu_id"], name: "index_menu_items_on_menu_id"
    t.index ["parent_id"], name: "index_menu_items_on_parent_id"
  end

  create_table "menus", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.string "location", null: false
    t.string "name", null: false
    t.bigint "site_id", null: false
    t.datetime "updated_at", null: false
    t.index ["site_id", "location"], name: "index_menus_on_site_id_and_location", unique: true
    t.index ["site_id"], name: "index_menus_on_site_id"
  end

  create_table "newsletter_subscribers", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.string "email", null: false
    t.bigint "site_id", null: false
    t.string "status", default: "pending", null: false
    t.datetime "updated_at", null: false
    t.index ["site_id", "email"], name: "index_newsletter_subscribers_on_site_id_and_email", unique: true
    t.index ["site_id"], name: "index_newsletter_subscribers_on_site_id"
  end

  create_table "options", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.string "key", null: false
    t.bigint "site_id", null: false
    t.datetime "updated_at", null: false
    t.jsonb "value", default: {}, null: false
    t.index ["site_id", "key"], name: "index_options_on_site_id_and_key", unique: true
    t.index ["site_id"], name: "index_options_on_site_id"
  end

  create_table "pages", force: :cascade do |t|
    t.bigint "author_id", null: false
    t.string "breadcrumb_title"
    t.string "canonical_url_override"
    t.jsonb "content", default: [], null: false
    t.boolean "cornerstone", default: false, null: false
    t.datetime "created_at", null: false
    t.jsonb "draft_content"
    t.boolean "hide_title", default: false, null: false
    t.string "live_render_mode", default: "native", null: false
    t.integer "menu_order", default: 0, null: false
    t.jsonb "meta", default: {}, null: false
    t.boolean "nofollow", default: false
    t.boolean "noindex", default: false
    t.text "og_description"
    t.string "og_image_url"
    t.string "og_title"
    t.text "original_import_html"
    t.string "original_import_url"
    t.bigint "parent_id"
    t.string "public_path"
    t.boolean "robots_noarchive", default: false, null: false
    t.boolean "robots_noimageindex", default: false, null: false
    t.boolean "robots_nosnippet", default: false, null: false
    t.string "schema_article_type", default: "Article"
    t.string "schema_page_type", default: "WebPage"
    t.text "seo_description"
    t.string "seo_focus_keyword"
    t.string "seo_slug_override"
    t.string "seo_title"
    t.bigint "site_id", null: false
    t.string "slug", null: false
    t.string "status", default: "draft", null: false
    t.string "template", default: "default", null: false
    t.string "template_for"
    t.string "title", null: false
    t.string "twitter_card_type", default: "summary_large_image"
    t.text "twitter_description"
    t.string "twitter_image_url"
    t.string "twitter_title"
    t.datetime "updated_at", null: false
    t.index ["author_id"], name: "index_pages_on_author_id"
    t.index ["live_render_mode"], name: "index_pages_on_live_render_mode"
    t.index ["parent_id"], name: "index_pages_on_parent_id"
    t.index ["site_id", "public_path"], name: "index_pages_on_site_id_and_public_path", unique: true, where: "(public_path IS NOT NULL)"
    t.index ["site_id", "slug"], name: "index_pages_on_site_id_and_slug", unique: true
    t.index ["site_id", "template_for"], name: "index_pages_on_site_id_and_template_for"
    t.index ["site_id", "template_for"], name: "index_pages_unique_template_role", unique: true, where: "(template_for IS NOT NULL)"
    t.index ["site_id"], name: "index_pages_on_site_id"
  end

  create_table "post_revisions", force: :cascade do |t|
    t.jsonb "content_snapshot", default: [], null: false
    t.datetime "created_at", null: false
    t.bigint "post_id", null: false
    t.string "title_snapshot", null: false
    t.datetime "updated_at", null: false
    t.bigint "user_id", null: false
    t.index ["post_id"], name: "index_post_revisions_on_post_id"
    t.index ["user_id"], name: "index_post_revisions_on_user_id"
  end

  create_table "post_terms", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.bigint "term_id", null: false
    t.bigint "termable_id", null: false
    t.string "termable_type", null: false
    t.datetime "updated_at", null: false
    t.index ["term_id", "termable_type", "termable_id"], name: "index_post_terms_uniqueness", unique: true
    t.index ["term_id"], name: "index_post_terms_on_term_id"
    t.index ["termable_type", "termable_id"], name: "index_post_terms_on_termable"
  end

  create_table "posts", force: :cascade do |t|
    t.bigint "author_id", null: false
    t.string "breadcrumb_title"
    t.string "canonical_url_override"
    t.jsonb "content", default: [], null: false
    t.datetime "content_modified_at"
    t.boolean "cornerstone", default: false, null: false
    t.datetime "created_at", null: false
    t.jsonb "draft_content"
    t.text "excerpt"
    t.string "featured_image_alt"
    t.bigint "featured_image_id"
    t.jsonb "meta", default: {}, null: false
    t.boolean "nofollow", default: false
    t.boolean "noindex", default: false
    t.text "og_description"
    t.string "og_image_url"
    t.string "og_title"
    t.datetime "published_at"
    t.boolean "robots_noarchive", default: false, null: false
    t.boolean "robots_noimageindex", default: false, null: false
    t.boolean "robots_nosnippet", default: false, null: false
    t.datetime "scheduled_for"
    t.string "schema_article_type", default: "Article"
    t.string "schema_page_type", default: "WebPage"
    t.text "seo_description"
    t.string "seo_focus_keyword"
    t.string "seo_slug_override"
    t.string "seo_title"
    t.bigint "site_id", null: false
    t.string "slug", null: false
    t.string "status", default: "draft", null: false
    t.string "title", null: false
    t.string "twitter_card_type", default: "summary_large_image"
    t.text "twitter_description"
    t.string "twitter_image_url"
    t.string "twitter_title"
    t.datetime "updated_at", null: false
    t.index ["author_id"], name: "index_posts_on_author_id"
    t.index ["content"], name: "index_posts_on_content", using: :gin
    t.index ["featured_image_id"], name: "index_posts_on_featured_image_id"
    t.index ["published_at"], name: "index_posts_on_published_at"
    t.index ["site_id", "slug"], name: "index_posts_on_site_id_and_slug", unique: true
    t.index ["site_id"], name: "index_posts_on_site_id"
    t.index ["status"], name: "index_posts_on_status"
  end

  create_table "roles", force: :cascade do |t|
    t.jsonb "capabilities", default: [], null: false
    t.datetime "created_at", null: false
    t.string "name", null: false
    t.datetime "updated_at", null: false
    t.index ["name"], name: "index_roles_on_name", unique: true
  end

  create_table "site_custom_domains", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.string "domain", null: false
    t.text "error_message"
    t.datetime "last_checked_at"
    t.bigint "site_id", null: false
    t.string "status", default: "pending", null: false
    t.datetime "updated_at", null: false
    t.datetime "verified_at"
    t.index ["domain"], name: "index_site_custom_domains_on_domain", unique: true
    t.index ["site_id", "status"], name: "index_site_custom_domains_on_site_id_and_status"
    t.index ["site_id"], name: "index_site_custom_domains_on_site_id"
  end

  create_table "site_invitations", force: :cascade do |t|
    t.datetime "accepted_at"
    t.datetime "created_at", null: false
    t.string "email", null: false
    t.datetime "expires_at", null: false
    t.string "role", default: "editor", null: false
    t.bigint "site_id", null: false
    t.string "token", null: false
    t.datetime "updated_at", null: false
    t.index ["site_id", "email"], name: "index_site_invitations_on_site_id_and_email", unique: true
    t.index ["site_id"], name: "index_site_invitations_on_site_id"
    t.index ["token"], name: "index_site_invitations_on_token", unique: true
  end

  create_table "site_plugin_activations", force: :cascade do |t|
    t.boolean "active", default: true, null: false
    t.datetime "created_at", null: false
    t.bigint "installed_plugin_id", null: false
    t.jsonb "settings", default: {}, null: false
    t.bigint "site_id", null: false
    t.datetime "updated_at", null: false
    t.index ["installed_plugin_id"], name: "index_site_plugin_activations_on_installed_plugin_id"
    t.index ["site_id", "installed_plugin_id"], name: "idx_site_plugin_unique", unique: true
    t.index ["site_id"], name: "index_site_plugin_activations_on_site_id"
  end

  create_table "sites", force: :cascade do |t|
    t.boolean "active", default: true, null: false
    t.string "active_theme", default: "default", null: false
    t.string "capability_tier", default: "trusted", null: false
    t.datetime "created_at", null: false
    t.string "domain", null: false
    t.boolean "is_default", default: false, null: false
    t.string "logo_url"
    t.string "name", null: false
    t.string "plan", default: "free", null: false
    t.jsonb "settings", default: {}, null: false
    t.string "subdomain"
    t.datetime "updated_at", null: false
    t.index ["domain"], name: "index_sites_on_domain", unique: true
    t.index ["is_default"], name: "index_sites_on_is_default", unique: true, where: "(is_default = true)"
    t.index ["subdomain"], name: "index_sites_on_subdomain", unique: true, where: "(subdomain IS NOT NULL)"
  end

  create_table "solid_cache_entries", force: :cascade do |t|
    t.integer "byte_size", null: false
    t.datetime "created_at", null: false
    t.binary "key", null: false
    t.bigint "key_hash", null: false
    t.binary "value", null: false
    t.index ["byte_size"], name: "index_solid_cache_entries_on_byte_size"
    t.index ["key_hash", "byte_size"], name: "index_solid_cache_entries_on_key_hash_and_byte_size"
    t.index ["key_hash"], name: "index_solid_cache_entries_on_key_hash", unique: true
  end

  create_table "solid_queue_blocked_executions", force: :cascade do |t|
    t.string "concurrency_key", null: false
    t.datetime "created_at", null: false
    t.datetime "expires_at", null: false
    t.bigint "job_id", null: false
    t.integer "priority", default: 0, null: false
    t.string "queue_name", null: false
    t.index ["concurrency_key", "priority", "job_id"], name: "index_solid_queue_blocked_executions_for_release"
    t.index ["expires_at", "concurrency_key"], name: "index_solid_queue_blocked_executions_for_maintenance"
    t.index ["job_id"], name: "index_solid_queue_blocked_executions_on_job_id", unique: true
  end

  create_table "solid_queue_claimed_executions", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.bigint "job_id", null: false
    t.bigint "process_id"
    t.index ["job_id"], name: "index_solid_queue_claimed_executions_on_job_id", unique: true
    t.index ["process_id", "job_id"], name: "index_solid_queue_claimed_executions_on_process_id_and_job_id"
  end

  create_table "solid_queue_failed_executions", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.text "error"
    t.bigint "job_id", null: false
    t.index ["job_id"], name: "index_solid_queue_failed_executions_on_job_id", unique: true
  end

  create_table "solid_queue_jobs", force: :cascade do |t|
    t.string "active_job_id"
    t.text "arguments"
    t.string "class_name", null: false
    t.string "concurrency_key"
    t.datetime "created_at", null: false
    t.datetime "finished_at"
    t.integer "priority", default: 0, null: false
    t.string "queue_name", null: false
    t.datetime "scheduled_at"
    t.datetime "updated_at", null: false
    t.index ["active_job_id"], name: "index_solid_queue_jobs_on_active_job_id"
    t.index ["class_name"], name: "index_solid_queue_jobs_on_class_name"
    t.index ["finished_at"], name: "index_solid_queue_jobs_on_finished_at"
    t.index ["queue_name", "finished_at"], name: "index_solid_queue_jobs_for_filtering"
    t.index ["scheduled_at", "finished_at"], name: "index_solid_queue_jobs_for_alerting"
  end

  create_table "solid_queue_pauses", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.string "queue_name", null: false
    t.index ["queue_name"], name: "index_solid_queue_pauses_on_queue_name", unique: true
  end

  create_table "solid_queue_processes", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.string "hostname"
    t.string "kind", null: false
    t.datetime "last_heartbeat_at", null: false
    t.text "metadata"
    t.string "name", null: false
    t.integer "pid", null: false
    t.bigint "supervisor_id"
    t.index ["last_heartbeat_at"], name: "index_solid_queue_processes_on_last_heartbeat_at"
    t.index ["name", "supervisor_id"], name: "index_solid_queue_processes_on_name_and_supervisor_id", unique: true
    t.index ["supervisor_id"], name: "index_solid_queue_processes_on_supervisor_id"
  end

  create_table "solid_queue_ready_executions", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.bigint "job_id", null: false
    t.integer "priority", default: 0, null: false
    t.string "queue_name", null: false
    t.index ["job_id"], name: "index_solid_queue_ready_executions_on_job_id", unique: true
    t.index ["priority", "job_id"], name: "index_solid_queue_poll_all"
    t.index ["queue_name", "priority", "job_id"], name: "index_solid_queue_poll_by_queue"
  end

  create_table "solid_queue_recurring_executions", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.bigint "job_id", null: false
    t.datetime "run_at", null: false
    t.string "task_key", null: false
    t.index ["job_id"], name: "index_solid_queue_recurring_executions_on_job_id", unique: true
    t.index ["task_key", "run_at"], name: "index_solid_queue_recurring_executions_on_task_key_and_run_at", unique: true
  end

  create_table "solid_queue_recurring_tasks", force: :cascade do |t|
    t.text "arguments"
    t.string "class_name"
    t.string "command", limit: 2048
    t.datetime "created_at", null: false
    t.text "description"
    t.string "key", null: false
    t.integer "priority", default: 0
    t.string "queue_name"
    t.string "schedule", null: false
    t.boolean "static", default: true, null: false
    t.datetime "updated_at", null: false
    t.index ["key"], name: "index_solid_queue_recurring_tasks_on_key", unique: true
    t.index ["static"], name: "index_solid_queue_recurring_tasks_on_static"
  end

  create_table "solid_queue_scheduled_executions", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.bigint "job_id", null: false
    t.integer "priority", default: 0, null: false
    t.string "queue_name", null: false
    t.datetime "scheduled_at", null: false
    t.index ["job_id"], name: "index_solid_queue_scheduled_executions_on_job_id", unique: true
    t.index ["scheduled_at", "priority", "job_id"], name: "index_solid_queue_dispatch_all"
  end

  create_table "solid_queue_semaphores", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.datetime "expires_at", null: false
    t.string "key", null: false
    t.datetime "updated_at", null: false
    t.integer "value", default: 1, null: false
    t.index ["expires_at"], name: "index_solid_queue_semaphores_on_expires_at"
    t.index ["key", "value"], name: "index_solid_queue_semaphores_on_key_and_value"
    t.index ["key"], name: "index_solid_queue_semaphores_on_key", unique: true
  end

  create_table "terms", force: :cascade do |t|
    t.string "ancestry"
    t.datetime "created_at", null: false
    t.text "description"
    t.string "name", null: false
    t.bigint "site_id", null: false
    t.string "slug", null: false
    t.string "taxonomy", null: false
    t.datetime "updated_at", null: false
    t.index ["ancestry"], name: "index_terms_on_ancestry"
    t.index ["site_id", "taxonomy", "slug"], name: "index_terms_on_site_id_and_taxonomy_and_slug", unique: true
    t.index ["site_id"], name: "index_terms_on_site_id"
  end

  create_table "theme_part_overrides", force: :cascade do |t|
    t.text "body", default: "", null: false
    t.datetime "created_at", null: false
    t.string "part_key", null: false
    t.integer "revision", default: 0, null: false
    t.bigint "site_id", null: false
    t.string "theme_release_id", null: false
    t.datetime "updated_at", null: false
    t.index ["site_id", "theme_release_id", "part_key"], name: "index_theme_part_overrides_unique", unique: true
    t.index ["site_id"], name: "index_theme_part_overrides_on_site_id"
  end

  create_table "theme_part_revisions", force: :cascade do |t|
    t.text "body"
    t.datetime "created_at", null: false
    t.integer "revision_number", null: false
    t.bigint "theme_part_override_id", null: false
    t.index ["theme_part_override_id", "revision_number"], name: "index_theme_part_revisions_unique", unique: true
    t.index ["theme_part_override_id"], name: "index_theme_part_revisions_on_theme_part_override_id"
  end

  create_table "theme_region_overrides", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.jsonb "data", default: {}, null: false
    t.string "region_key", null: false
    t.integer "revision", default: 0, null: false
    t.bigint "site_id", null: false
    t.string "theme_release_id", null: false
    t.datetime "updated_at", null: false
    t.index ["site_id", "theme_release_id", "region_key"], name: "index_theme_region_overrides_unique", unique: true
    t.index ["site_id"], name: "index_theme_region_overrides_on_site_id"
  end

  create_table "theme_repository_sources", force: :cascade do |t|
    t.string "activation_base_slug"
    t.boolean "auto_activate", default: false, null: false
    t.boolean "auto_update", default: false, null: false
    t.string "branch", default: "main", null: false
    t.datetime "checked_at"
    t.datetime "created_at", null: false
    t.string "deployed_sha"
    t.text "error_message"
    t.bigint "github_app_connection_id"
    t.string "installed_slug"
    t.jsonb "releases", default: [], null: false
    t.string "repository", null: false
    t.bigint "site_id", null: false
    t.boolean "spa", default: false, null: false
    t.string "status", default: "queued", null: false
    t.datetime "updated_at", null: false
    t.bigint "user_id", null: false
    t.index ["github_app_connection_id"], name: "index_theme_repository_sources_on_github_app_connection_id"
    t.index ["site_id"], name: "index_theme_repository_sources_on_site_id"
    t.index ["user_id"], name: "index_theme_repository_sources_on_user_id"
  end

  create_table "theme_route_revisions", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.integer "revision_number", null: false
    t.jsonb "snapshot", default: {}, null: false
    t.bigint "theme_route_id", null: false
    t.bigint "user_id"
    t.index ["theme_route_id", "revision_number"], name: "idx_on_theme_route_id_revision_number_c7e0d7bca7", unique: true
    t.index ["theme_route_id"], name: "index_theme_route_revisions_on_theme_route_id"
    t.index ["user_id"], name: "index_theme_route_revisions_on_user_id"
  end

  create_table "theme_routes", force: :cascade do |t|
    t.string "canonical_url"
    t.datetime "created_at", null: false
    t.jsonb "draft_data", default: {}, null: false
    t.text "meta_description"
    t.string "navigation_label"
    t.string "navigation_location"
    t.integer "navigation_position", default: 0, null: false
    t.string "path", null: false
    t.datetime "published_at"
    t.integer "revision", default: 0, null: false
    t.string "robots", default: "index, follow", null: false
    t.string "route_key", null: false
    t.jsonb "schema_json", default: {}, null: false
    t.string "seo_title"
    t.bigint "site_id", null: false
    t.boolean "sitemap", default: true, null: false
    t.bigint "social_image_id"
    t.string "status", default: "published", null: false
    t.string "theme_release_id", null: false
    t.string "title_override"
    t.datetime "updated_at", null: false
    t.index ["site_id", "path"], name: "index_theme_routes_on_site_id_and_path"
    t.index ["site_id", "status"], name: "index_theme_routes_on_site_id_and_status"
    t.index ["site_id", "theme_release_id", "path"], name: "index_theme_routes_release_path", unique: true
    t.index ["site_id", "theme_release_id", "route_key"], name: "idx_on_site_id_theme_release_id_route_key_2fd5fe8bab"
    t.index ["site_id"], name: "index_theme_routes_on_site_id"
    t.index ["social_image_id"], name: "index_theme_routes_on_social_image_id"
  end

  create_table "themes", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.jsonb "customizer_settings", default: {}, null: false
    t.string "name", null: false
    t.string "slug", null: false
    t.datetime "updated_at", null: false
    t.index ["slug"], name: "index_themes_on_slug", unique: true
  end

  create_table "user_sites", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.string "role", default: "editor", null: false
    t.bigint "site_id", null: false
    t.datetime "updated_at", null: false
    t.bigint "user_id", null: false
    t.index ["site_id"], name: "index_user_sites_on_site_id"
    t.index ["user_id", "site_id"], name: "index_user_sites_on_user_id_and_site_id", unique: true
    t.index ["user_id"], name: "index_user_sites_on_user_id"
  end

  create_table "users", force: :cascade do |t|
    t.bigint "avatar_item_id"
    t.string "avatar_url"
    t.text "bio"
    t.datetime "created_at", null: false
    t.datetime "current_sign_in_at"
    t.string "current_sign_in_ip"
    t.datetime "deactivated_at"
    t.string "email", null: false
    t.string "encrypted_password", default: "", null: false
    t.string "job_title"
    t.datetime "last_sign_in_at"
    t.string "last_sign_in_ip"
    t.string "name", null: false
    t.jsonb "profile_links", default: [], null: false
    t.datetime "remember_created_at"
    t.datetime "reset_password_sent_at"
    t.string "reset_password_token"
    t.bigint "role_id", null: false
    t.integer "sign_in_count", default: 0, null: false
    t.bigint "site_id", null: false
    t.datetime "updated_at", null: false
    t.index ["avatar_item_id"], name: "index_users_on_avatar_item_id"
    t.index ["email"], name: "index_users_on_email", unique: true
    t.index ["reset_password_token"], name: "index_users_on_reset_password_token", unique: true
    t.index ["role_id"], name: "index_users_on_role_id"
    t.index ["site_id"], name: "index_users_on_site_id"
  end

  create_table "webhook_deliveries", force: :cascade do |t|
    t.integer "attempts", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "delivered_at"
    t.text "error"
    t.string "event", null: false
    t.jsonb "payload", default: {}, null: false
    t.integer "response_code"
    t.datetime "updated_at", null: false
    t.bigint "webhook_endpoint_id", null: false
    t.index ["webhook_endpoint_id", "created_at"], name: "index_webhook_deliveries_on_webhook_endpoint_id_and_created_at"
    t.index ["webhook_endpoint_id"], name: "index_webhook_deliveries_on_webhook_endpoint_id"
  end

  create_table "webhook_endpoints", force: :cascade do |t|
    t.boolean "active", default: true, null: false
    t.datetime "created_at", null: false
    t.jsonb "events", default: [], null: false
    t.string "name", null: false
    t.string "secret", null: false
    t.bigint "site_id", null: false
    t.datetime "updated_at", null: false
    t.string "url", null: false
    t.index ["site_id"], name: "index_webhook_endpoints_on_site_id"
  end

  create_table "website_imports", force: :cascade do |t|
    t.jsonb "allowed_origins", default: [], null: false
    t.string "capture_id", null: false
    t.integer "captured_pages", default: 0, null: false
    t.datetime "created_at", null: false
    t.text "error_message"
    t.datetime "finished_at"
    t.jsonb "imported_page_ids", default: [], null: false
    t.integer "mapped_pages", default: 0, null: false
    t.integer "max_depth", default: 6, null: false
    t.integer "max_pages", default: 80, null: false
    t.boolean "ownership_confirmed", default: false, null: false
    t.jsonb "report", default: {}, null: false
    t.bigint "site_id", null: false
    t.string "source_url", null: false
    t.datetime "started_at"
    t.string "status", default: "queued", null: false
    t.datetime "updated_at", null: false
    t.bigint "user_id", null: false
    t.index ["capture_id"], name: "index_website_imports_on_capture_id", unique: true
    t.index ["site_id", "created_at"], name: "index_website_imports_on_site_id_and_created_at"
    t.index ["site_id"], name: "index_website_imports_on_site_id"
    t.index ["status"], name: "index_website_imports_on_status"
    t.index ["user_id"], name: "index_website_imports_on_user_id"
  end

  create_table "widgets", force: :cascade do |t|
    t.string "area"
    t.jsonb "config"
    t.datetime "created_at", null: false
    t.string "kind"
    t.integer "position"
    t.bigint "site_id", null: false
    t.string "title"
    t.datetime "updated_at", null: false
    t.index ["site_id"], name: "index_widgets_on_site_id"
  end

  add_foreign_key "active_storage_attachments", "active_storage_blobs", column: "blob_id"
  add_foreign_key "active_storage_variant_records", "active_storage_blobs", column: "blob_id"
  add_foreign_key "agent_activities", "agent_credentials", on_delete: :nullify
  add_foreign_key "agent_activities", "sites"
  add_foreign_key "agent_credentials", "sites"
  add_foreign_key "agent_credentials", "users"
  add_foreign_key "ai_writer_usages", "sites", on_delete: :cascade
  add_foreign_key "api_tokens", "sites"
  add_foreign_key "builder_workspaces", "sites"
  add_foreign_key "comments", "posts"
  add_foreign_key "comments", "users"
  add_foreign_key "contact_form_messages", "sites"
  add_foreign_key "convert_site_links", "sites"
  add_foreign_key "convert_sso_identities", "sites", on_delete: :cascade
  add_foreign_key "convert_sso_identities", "users", on_delete: :cascade
  add_foreign_key "funnels_funnels", "sites"
  add_foreign_key "funnels_steps", "funnels_funnels", column: "funnel_id", on_delete: :cascade
  add_foreign_key "funnels_steps", "pages", on_delete: :cascade
  add_foreign_key "funnels_visits", "funnels_funnels", column: "funnel_id", on_delete: :cascade
  add_foreign_key "funnels_visits", "funnels_steps", column: "step_id", on_delete: :cascade
  add_foreign_key "github_app_connections", "sites"
  add_foreign_key "github_app_connections", "users"
  add_foreign_key "live_plugin_releases", "live_plugins"
  add_foreign_key "live_plugins", "live_plugin_releases", column: "active_release_id"
  add_foreign_key "live_plugins", "sites"
  add_foreign_key "media_items", "sites"
  add_foreign_key "media_items", "users", column: "uploaded_by_id"
  add_foreign_key "menu_items", "menu_items", column: "parent_id"
  add_foreign_key "menu_items", "menus"
  add_foreign_key "menus", "sites"
  add_foreign_key "newsletter_subscribers", "sites"
  add_foreign_key "options", "sites"
  add_foreign_key "pages", "pages", column: "parent_id"
  add_foreign_key "pages", "sites"
  add_foreign_key "pages", "users", column: "author_id"
  add_foreign_key "post_revisions", "posts"
  add_foreign_key "post_revisions", "users"
  add_foreign_key "post_terms", "terms"
  add_foreign_key "posts", "sites"
  add_foreign_key "posts", "users", column: "author_id"
  add_foreign_key "site_custom_domains", "sites"
  add_foreign_key "site_invitations", "sites"
  add_foreign_key "site_plugin_activations", "installed_plugins"
  add_foreign_key "site_plugin_activations", "sites"
  add_foreign_key "solid_queue_blocked_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_claimed_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_failed_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_ready_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_recurring_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_scheduled_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "terms", "sites"
  add_foreign_key "theme_part_overrides", "sites"
  add_foreign_key "theme_part_revisions", "theme_part_overrides"
  add_foreign_key "theme_region_overrides", "sites"
  add_foreign_key "theme_repository_sources", "github_app_connections"
  add_foreign_key "theme_repository_sources", "sites"
  add_foreign_key "theme_repository_sources", "users"
  add_foreign_key "theme_route_revisions", "theme_routes"
  add_foreign_key "theme_route_revisions", "users"
  add_foreign_key "theme_routes", "media_items", column: "social_image_id"
  add_foreign_key "theme_routes", "sites"
  add_foreign_key "user_sites", "sites"
  add_foreign_key "user_sites", "users"
  add_foreign_key "users", "media_items", column: "avatar_item_id", on_delete: :nullify
  add_foreign_key "users", "roles"
  add_foreign_key "users", "sites"
  add_foreign_key "webhook_deliveries", "webhook_endpoints"
  add_foreign_key "webhook_endpoints", "sites"
  add_foreign_key "website_imports", "sites"
  add_foreign_key "website_imports", "users"
  add_foreign_key "widgets", "sites"
end
