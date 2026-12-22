module PageBuilder
  class BuilderController < ::ApplicationController
    before_action :authenticate_user!
    before_action :require_admin_access!
    before_action :set_record, except: %i[index upload_asset workspace_pages workspace_captures workspace_capture import_workspace_capture]
    layout :resolve_layout
    helper_method :builder_return_path, :builder_return_label

    # Builder.js uploads via a raw FormData fetch (no Rails CSRF header) from an already
    # authenticated admin session — skip token verification for this one action.
    protect_from_forgery with: :null_session, only: :upload_asset

    def index
      @posts = Current.site.posts.published.order(updated_at: :desc).limit(12)
      @pages = Current.site.pages.published.order(updated_at: :desc).limit(12)
    end

    def edit
      @html = builder_block&.dig("data", "html") || ""
      @saved_store = builder_block&.dig("data", "store") || {}
      @saved_custom_css = builder_block&.dig("data", "custom_css") || ""
      @saved_custom_js = builder_block&.dig("data", "custom_js") || ""
      @saved_html_body = @html.to_s[/<body[^>]*>(.*?)<\/body>/m, 1].presence || @html.to_s
      @public_record_url = public_record_url
      @site_parts = Current.site.builder_site_parts
      @site_components = SiteComponents.new(Current.site).all
      draft_parts = builder_block&.dig("data", "site_parts")
      @site_parts = @site_parts.merge(draft_parts) if draft_parts.is_a?(Hash)
      # Builder v2 intentionally starts from its normalized recursive store. The email-era
      # elementLists model and HTML-to-store reconstruction are not compatibility constraints.
      @saved_store = {} unless @saved_store["version"] == 2
      @html_design = false
    end

    # The back button returns to where the page was opened from: a funnel, or the Pages list.
    def builder_return_path
      from = params[:from].to_s
      from.match?(%r{\A/plugins/funnels/\d+\z}) ? from : "/admin/pages"
    end
    private :builder_return_path

    def builder_return_label
      return "Back to the funnel" if builder_return_path.start_with?("/plugins/funnels")

      @record.is_a?(Page) ? "Back to Pages" : "Back to the post"
    end
    private :builder_return_label

    def preview
      @record.content = @record.editing_blocks.deep_dup if @record.respond_to?(:editing_blocks)
      draft_title = @record.content_blocks.find { |block| block["type"] == "page_builder" }&.dig("data", "store", "settings", "title")
      @record.title = draft_title if draft_title.is_a?(String) && draft_title.present?
      ThemeManager.activate_for_request!(self, Current.site.active_theme, preview: true)
      return preview_content_template if @record.is_a?(Page) && @record.template_for.present?
      if @record.is_a?(Page) && @record.builder_canvas?
        @page = @record
        return render(template: "pages/canvas", locals: { page: @record }, layout: "canvas")
      end
      if @record.is_a?(Page)
        @page = @record
        template = "pages/#{@record.template}"
        locals = { page: @record }
      else
        @post = @record
        template = "posts/show"
        locals = { post: @record }
      end
      render template: template, locals: locals, layout: "application"
    rescue ActionView::MissingTemplate
      fallback = @record.is_a?(Page) ? "pages/default" : "posts/show"
      render fallback, locals: locals, layout: "application"
    end

    def preview_content_template
      template = @record
      @page = template
      case template.template_for
      when "single_post"
        @post = Current.site.posts.published.order(updated_at: :desc).first || Current.site.posts.new(title: "Example post", author: current_user, content: [])
        @page = @post
        @template_body = TemplateRenderer.render(template, view_context: view_context, locals: { post: @post })
        render template: "posts/template", layout: "application"
      when "index", "archive"
        @posts = Current.site.posts.published.includes(:author).order(published_at: :desc).page(1).per(9)
        @template_body = TemplateRenderer.render(template, view_context: view_context)
        render template: "posts/template_index", layout: "application"
      when "single_author"
        @author = current_user
        @posts = Current.site.posts.published.where(author: @author).order(published_at: :desc).page(1).per(9)
        @template_body = TemplateRenderer.render(template, view_context: view_context, locals: { author: @author })
        render template: "authors/template", layout: "application"
      else
        render html: TemplateRenderer.render(template, view_context: view_context), layout: "application"
      end
    end
    private :preview_content_template

    def workspace_pages
      pages = Current.site.pages.where.not(status: "trashed").ordered.includes(:author).map do |page|
        block = page.content_blocks.find { |item| item["type"] == "page_builder" }
        {
          id: page.id,
          title: page.title,
          slug: page.slug,
          status: page.status,
          template: page.template,
          updated_at: page.updated_at.iso8601,
          builder_url: "/builder/page/#{page.id}",
          public_url: page.status == "published" ? "/pages/#{page.slug}" : nil,
          preview_html: block&.dig("data", "html").to_s
        }
      end
      render json: { pages: pages }
    end

    # Captures are deliberately read from a server-owned directory and addressed by a strict
    # slug. The browser never submits an arbitrary filesystem path, and copied scripts are not
    # returned: only the reviewed, native builder payload produced by map-site-capture.js is.
    def workspace_captures
      return deny_builder_capability!(:raw_html_server) unless site_capability_granted?(:raw_html_server)
      return render json: { captures: [] } unless site_captures_root.directory?

      removed_captures = Array(Current.site.setting("removed_site_captures", []))
      captures = Dir.children(site_captures_root).filter_map do |capture_id|
        next if removed_captures.include?(capture_id)
        next unless valid_capture_id?(capture_id)
        next unless capture_visible_to_current_site?(capture_id)

        directory = site_captures_root.join(capture_id)
        manifest_path = directory.join("manifest.json")
        next unless directory.directory? && manifest_path.file?

        manifest = JSON.parse(manifest_path.read)
        payload_path = directory.join(manifest["format"] == "ink-site-capture-v2" ? "site-builder-payload.json" : "builder-payload.json")
        next unless payload_path.file?

        payload = JSON.parse(payload_path.read)
        report = payload.fetch("importReport", {})
        {
          id: capture_id,
          source: manifest["source"],
          captured_at: manifest["capturedAt"] || manifest["captured_at"],
          kind: payload["format"] == "ink-builder-site-import-v1" ? "site" : "page",
          pages: report["mappedPages"] || 1,
          native_sections: report["nativeSections"] || payload.fetch("pages", []).sum { |page| page.dig("payload", "importReport", "nativeSections").to_i },
          captured_nodes: report["capturedNodes"] || payload.fetch("pages", []).sum { |page| page.dig("payload", "importReport", "capturedNodes").to_i }
        }
      rescue JSON::ParserError
        nil
      end
      render json: { captures: captures.sort_by { |capture| capture[:id] } }
    end

    def workspace_capture
      return render json: { error: "Invalid capture" }, status: :bad_request unless valid_capture_id?(params[:capture_id])
      return deny_builder_capability!(:raw_html_server) unless site_capability_granted?(:raw_html_server)
      return render json: { error: "Capture not found" }, status: :not_found unless capture_visible_to_current_site?(params[:capture_id])

      directory = site_captures_root.join(params[:capture_id])
      payload_path = directory.join("site-builder-payload.json")
      payload_path = directory.join("builder-payload.json") unless payload_path.file?
      return render json: { error: "Capture not found" }, status: :not_found unless payload_path.file?

      render json: JSON.parse(payload_path.read)
    rescue JSON::ParserError
      render json: { error: "Capture payload is invalid" }, status: :unprocessable_entity
    end

    def import_workspace_capture
      return render json: { error: "Invalid capture" }, status: :bad_request unless valid_capture_id?(params[:capture_id])
      return deny_builder_capability!(:raw_html_server) unless site_capability_granted?(:raw_html_server)
      return render json: { error: "Capture not found" }, status: :not_found unless capture_visible_to_current_site?(params[:capture_id])

      payload_path = site_captures_root.join(params[:capture_id], "site-builder-payload.json")
      return render json: { error: "Mapped site capture not found" }, status: :not_found unless payload_path.file?

      site_payload = JSON.parse(payload_path.read)
      return render json: { error: "Unsupported site payload" }, status: :unprocessable_entity unless site_payload["format"] == "ink-builder-site-import-v1"

      imported = import_captured_pages!(site_payload, params[:capture_id])
      render json: { ok: true, pages: imported, first_builder_url: imported.first&.fetch(:builder_url) }
    rescue JSON::ParserError
      render json: { error: "Site payload is invalid" }, status: :unprocessable_entity
    rescue ActiveRecord::RecordInvalid => error
      render json: { error: error.record.errors.full_messages.to_sentence }, status: :unprocessable_entity
    end

    def save
      if !site_capability_granted?(:custom_code) && (params[:custom_css].to_s.strip.present? || params[:custom_js].to_s.strip.present?)
        return deny_builder_capability!(:custom_code)
      end
      workspace = Workspace.find_by(site: Current.site, record_type: @record.class.name, record_id: @record.id)
      if workspace && workspace.document.present?
        workspace.with_lock do
          if params[:collaboration_revision].nil? || params[:collaboration_revision].to_i != workspace.revision
            return render json: { error: "This page has a shared draft. Join live editing and sync before saving." }, status: :conflict
          end
          save_document
        end
      else
        save_document
      end
    rescue ActiveRecord::RecordInvalid => error
      render json: { error: error.record.errors.full_messages.to_sentence }, status: :unprocessable_entity
    end

    def save_document
      html = params[:html].to_s
      store = params[:store].presence
      custom_css = params[:custom_css].to_s
      custom_js = params[:custom_js].to_s
      @record.class.transaction do
        publishing = ActiveModel::Type::Boolean.new.cast(params[:publish])
        site_parts = {}
        if params[:site_parts].present?
          site_parts = params[:site_parts].respond_to?(:to_unsafe_h) ? params[:site_parts].to_unsafe_h : params[:site_parts].to_h
          # A page only submits the global parts it currently references. Merge those edited
          # canonical trees into the site registry; never erase an unrelated footer simply
          # because the current page only uses a header (or vice versa).
          if publishing
            Current.site.with_lock do
              Current.site.set_builder_site_parts!(Current.site.builder_site_parts.merge(site_parts.slice("header", "footer")))
            end
          end
        end

        blocks = @record.editing_blocks.deep_dup
        block = { "type" => "page_builder", "data" => { "html" => html } }
        block["data"]["site_parts"] = site_parts.slice("header", "footer") if !publishing && site_parts.present?
        block["data"]["store"] = store if store
        block["data"]["custom_css"] = custom_css if custom_css.present?
        block["data"]["custom_js"] = custom_js if custom_js.present?
        idx = blocks.index { |b| b["type"] == "page_builder" }
        idx ? blocks[idx] = block : blocks << block
        attributes = { content: blocks }
        title = store&.dig(:settings, :title) || store&.dig("settings", "title")
        attributes[:title] = title.strip if title.is_a?(String) && title.strip.present? && (publishing || @record.status != "published")
        if !publishing
          attributes[:draft_content] = attributes.delete(:content)
        end
        if publishing
          attributes[:status] = "published"
          attributes[:live_render_mode] = "native" if @record.is_a?(Page)
          attributes[:draft_content] = nil if @record.has_attribute?(:draft_content)
        end
        @record.update!(attributes)
      end

      render json: {
        ok: true,
        # Kept under the historical key for existing builder clients; content is stored as
        # raw `{{ }}` tokens now, not ERB.
        erb_length: html.length,
        status: @record.status,
        public_url: public_record_url,
        preview_url: preview_record_url
      }
    end

    def publish_original_import
      return deny_builder_capability!(:raw_html_server) unless site_capability_granted?(:raw_html_server)
      return render json: { error: "Only imported pages have an original publication track." }, status: :unprocessable_entity unless @record.is_a?(Page) && @record.original_import_available?

      @record.publish_original_import!
      render json: { ok: true, status: @record.status, live_render_mode: @record.live_render_mode, public_url: public_record_url }
    rescue ActiveRecord::RecordInvalid
      render json: { error: @record.errors.full_messages.to_sentence.presence || "Original import cannot be published." }, status: :unprocessable_entity
    end

    # Builder.js assetUploadHandler: accepts a multipart file upload, stores it in the
    # site's media library, and returns { url: ... } as Builder.js expects.
    def upload_asset
      # Current.user is set by ApplicationController#set_current_attributes from the
      # authenticated session (see the User Load in the request log).
      item = Current.site.media_items.build(uploaded_by: Current.user)
      item.file.attach(params[:file])
      if item.save
        render json: { url: item.url }
      else
        render json: { error: item.errors.full_messages.to_sentence }, status: :unprocessable_entity
      end
    end

    private

    def resolve_layout
      return "admin" if action_name == "index"
      return "application" if action_name == "preview"

      "page_builder"
    end

    # A missing or foreign record must not render inside the builder layout (which expects
    # a loaded @record); answer with a plain 404 instead.
    def render_not_found
      respond_to do |format|
        format.html { render plain: "Not found", status: :not_found }
        format.any { head :not_found }
      end
    end

    def require_admin_access!
      allowed = current_user&.can_access_admin?(Current.site)
      redirect_to root_path, alert: "Not authorized" unless allowed
    end

    # Builder endpoints always answer JSON so the editor can surface the reason.
    def deny_builder_capability!(capability)
      render json: { error: SiteCapabilities.denied_message(capability, site: Current.site), capability: capability.to_s }, status: :forbidden
      false
    end

    # Captures produced by a WebsiteImport belong to that site; legacy captures with no
    # import record are only visible to trusted sites.
    def capture_visible_to_current_site?(capture_id)
      website_import = WebsiteImport.find_by(capture_id: capture_id)
      if website_import
        website_import.site_id == Current.site.id
      else
        Current.site&.trusted_tier? == true
      end
    end

    def set_record
      @record = if params[:record_type] == "page"
                  Current.site.pages.friendly.find(params[:record_id])
      else
                  Current.site.posts.friendly.find(params[:record_id])
      end
    end

    def builder_block
      (@record.respond_to?(:editing_blocks) ? @record.editing_blocks : @record.content_blocks).find { |b| b["type"] == "page_builder" }
    end

    def public_record_url
      return unless @record.status == "published"

      if @record.is_a?(Page) && @record.template_for.present?
        case @record.template_for
        when "index", "archive" then "/posts"
        when "single_post"
          post = Current.site.posts.published.order(updated_at: :desc).first
          "/posts/#{post.slug}" if post
        when "single_author" then "/authors/#{current_user.to_param}"
        end
      else
        @record.is_a?(Page) ? @record.url : "/posts/#{@record.slug}"
      end
    end

    def preview_record_url
      "/builder/#{@record.is_a?(Page) ? 'page' : 'post'}/#{@record.id}/preview"
    end

    def site_captures_root
      Rails.root.join("tmp", "site-captures")
    end

    def valid_capture_id?(capture_id)
      capture_id.to_s.match?(/\A[a-z0-9][a-z0-9_-]*\z/i)
    end

    def import_captured_pages!(site_payload, capture_id)
      CapturedSiteImporter.new(site: Current.site, user: current_user, capture_id: capture_id).import!(site_payload)
    end

    def unique_import_slug(desired, reserved = Set.new)
      base = desired.to_s.parameterize.presence || "imported-page"
      candidate = base
      suffix = 2
      while reserved.include?(candidate) || Current.site.pages.exists?(slug: candidate)
        candidate = "#{base}-#{suffix}"
        suffix += 1
      end
      candidate
    end

    # The native store is editable, but the captured source is also a deliberate publication
    # artifact. Persist it on the Page during import so the public original track never relies
    # on tmp/site-captures surviving a deploy. Its base URL keeps original CSS, fonts, media,
    # and runtime dependencies resolving while the native version is rebuilt.
    def imported_source_html(capture_id, source_url)
      manifest_path = Dir.glob(site_captures_root.join(capture_id, "pages", "*", "manifest.json").to_s).find do |path|
        JSON.parse(File.read(path))["source"] == source_url
      rescue JSON::ParserError
        false
      end
      return nil unless manifest_path

      source_path = Pathname.new(manifest_path).dirname.join("source.html")
      return nil unless source_path.file?

      html = source_path.read
      base = %(<base href="#{ERB::Util.html_escape(source_url)}">)
      return html if html.match?(/<base\b/i)

      if html.match?(/<head([^>]*)>/i)
        html.sub(/<head([^>]*)>/i, "<head\\1>#{base}")
      else
        "<!doctype html><html><head>#{base}</head><body>#{html}</body></html>"
      end
    end

    def rewrite_import_links!(nodes, slugs)
      Array(nodes).each do |node|
        url = node.dig("settings", "url")
        if url.to_s.start_with?("/pages/")
          desired = url.delete_prefix("/pages/")
          node["settings"]["url"] = "/pages/#{slugs.fetch(desired, desired)}"
        end
        rewrite_import_links!(node["children"], slugs)
      end
    end

    def rewrite_import_html_links(html, slugs)
      slugs.reduce(html.to_s) do |result, (desired, actual)|
        result.gsub(%r{(?<=["'])/pages/#{Regexp.escape(desired)}(?=(?:[?#][^"']*)?["'])}, "/pages/#{actual}")
      end
    end

    def materialize_import_node(node)
      materialized = {
        "id" => SecureRandom.uuid,
        "type" => node.fetch("type"),
        "settings" => node.fetch("settings", {}).deep_dup,
        "styles" => node.fetch("styles", {}),
        "children" => Array(node["children"]).map { |child| materialize_import_node(child) }
      }

      bind_imported_background!(materialized)
      materialized
    end

    def bind_imported_background!(node)
      return unless node["type"] == "container"

      layer = Array(node["children"]).find do |child|
        child.dig("settings", "importedLabel").to_s.match?(/background(?: image)?/i)
      end
      image = imported_descendant(layer, "image")
      return unless image

      node["settings"]["importedBackgroundImageId"] = image.fetch("id")
    end

    def imported_descendant(node, type)
      return unless node
      return node if node["type"] == type

      Array(node["children"]).each do |child|
        match = imported_descendant(child, type)
        return match if match
      end
      nil
    end
  end
end
