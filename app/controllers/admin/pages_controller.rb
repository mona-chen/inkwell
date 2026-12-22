module Admin
  class PagesController < BaseController
    include BulkContentActions
    before_action :set_page, only: %i[edit update destroy publish publish_original_import]

    def index
      @pages = Current.site.pages.where(template_for: nil).includes(:author)
      @pages = @pages.where.not(status: "trashed") unless params[:status] == "trashed"
      @pages = @pages.where(status: params[:status]) if params[:status].present? && %w[draft published trashed].include?(params[:status])
      @pages = @pages.where("title ILIKE ?", "%#{params[:q]}%") if params[:q].present?
      @pages = @pages.order(:menu_order).page(params[:page])
      @theme_routes = theme_routes_scope
      render Admin::PagesPage.new(pages: @pages, theme_routes: @theme_routes, status: params[:status], q: params[:q])
    end

    # "New page" asks what the page is for and opens the Builder. ?editor=text keeps the
    # written-page editor for people who only need text.
    def new
      @page = Current.site.pages.build(author: current_user)
      return if params[:editor] == "text" || !PageStarters.available?

      render_starters
    end

    def start
      return start_from_template if params[:template].present?

      starter = PageStarters.find(Current.site, params[:starter])
      return redirect_to(new_admin_page_path, alert: "Pick a starting point.") unless starter

      title = params[:title].to_s.strip.presence || (starter.key == "blank" ? "Untitled page" : starter.label)
      @page = Current.site.pages.build(title: title, author: current_user, status: "draft", template: "landing")
      authorize @page, :create?
      if @page.save
        redirect_to PageStarters.builder_path(@page, start: (starter.key unless starter.key == "blank"))
      else
        render_starters(status: :unprocessable_entity)
      end
    end

    def create
      attrs = page_params.to_h
      # "Save draft" should always create a draft, even if the form says published
      attrs["status"] = "draft" if params[:save_draft].present?
      # Allow blank title for drafts — default to Untitled so friendly_id works
      attrs["title"] = "Untitled" if attrs["title"].blank? && attrs["status"] == "draft"
      @page = Current.site.pages.build(attrs)
      @page.author = current_user
      authorize @page

      if @page.save
        redirect_to edit_admin_page_path(@page), notice: "Page created."
      else
        render :new, status: :unprocessable_entity
      end
    end

    def edit
      authorize @page
    end

    def update
      authorize @page
      attrs = page_params.to_h
      attrs["status"] = "draft" if params[:save_draft].present?
      attrs["title"] = @page.title.presence || "Untitled" if attrs["title"].blank? && (attrs["status"] == "draft" || @page.draft?)
      if @page.update(attrs)
        Inkwell::Hooks.fire(:post_updated, @page)
        respond_to do |format|
          format.json { render json: { ok: true, updated_at: @page.updated_at } }
          format.html { redirect_to edit_admin_page_path(@page), notice: "Saved." }
        end
      else
        respond_to do |format|
          format.json { render json: { errors: @page.errors.full_messages }, status: :unprocessable_entity }
          format.html { render :edit, status: :unprocessable_entity }
        end
      end
    end

    def destroy
      authorize @page
      @page.update!(status: "trashed")
      redirect_to admin_pages_path, notice: "Page moved to trash."
    end

    def publish
      authorize @page
      # The Publish button submits the main form, so persist the serialized draft from the
      # hidden field before committing it to live content (covers deletes made right before publish).
      @page.with_lock do
        @page.update!(page_params.except(:status, :content).to_h) if params[:page].present?
        @page.publish_native!
      end
      redirect_to edit_admin_page_path(@page), notice: "Published."
    rescue ActiveRecord::RecordInvalid
      render :edit, status: :unprocessable_entity
    end

    def publish_original_import
      return deny_site_capability!(:raw_html_server) unless site_capability_granted?(:raw_html_server)

      authorize @page
      @page.publish_original_import!
      redirect_to edit_admin_page_path(@page), notice: "Original import is live. Your native Builder version remains a draft."
    rescue ActiveRecord::RecordInvalid
      redirect_to edit_admin_page_path(@page), alert: "This page has no persisted original import to publish."
    end

    private

    def start_from_template
      template = PageTemplates.find(params[:template])
      return redirect_to(new_admin_page_path, alert: "Pick a starting point.") unless template

      title = params[:title].to_s.strip.presence || template.label
      @page = Current.site.pages.build(
        title: title, author: current_user, status: "draft", template: "landing",
        draft_content: PageTemplates.blocks(template, site: Current.site, title: title)
      )
      authorize @page, :create?
      @page.save ? redirect_to(PageStarters.builder_path(@page)) : render_starters(status: :unprocessable_entity)
    end

    def render_starters(status: :ok)
      render Admin::NewPagePage.new(
        starters: PageStarters.all(Current.site), templates: PageTemplates.all, page: @page, text_editor: !Current.site.customer_tier?
      ), status: status
    end

    def theme_routes_scope
      routes = ThemeRoute.active_for(Current.site)
      routes = routes.none if params[:status] == "trashed"
      routes = routes.where(status: params[:status]) if %w[draft published].include?(params[:status])
      if params[:q].present?
        term = "%#{params[:q]}%"
        routes = routes.where("path ILIKE :term OR route_key ILIKE :term OR title_override ILIKE :term OR seo_title ILIKE :term", term: term)
      end
      routes.ordered
    end

    def set_page
      @page = Current.site.pages.friendly.find(params[:id])
    end

    def page_params
      params.require(:page).permit(
        :title, :content, :draft_content, :status, :template, :template_for, :hide_title, :menu_order, :parent_id,
        :seo_title, :seo_description, :seo_focus_keyword, :seo_slug_override,
        :og_title, :og_description, :og_image_url, :twitter_card_type,
        :twitter_title, :twitter_description, :twitter_image_url,
        :canonical_url_override, :breadcrumb_title, :cornerstone,
        :schema_page_type, :schema_article_type,
        :noindex, :nofollow, :robots_noarchive, :robots_noimageindex, :robots_nosnippet
      )
    end
  end
end
