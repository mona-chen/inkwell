module Funnels
  class FunnelsController < Admin::BaseController
    TEMPLATES = {
      "lead" => { label: "Free guide", steps: [["Landing page", "optin", "guide"], ["Thank you", "thank_you", "guide-thanks"]] },
      "webinar" => { label: "Webinar or event", steps: [["Registration", "optin", "ten-talks"], ["Confirmation", "thank_you", "ten-talks-thanks"]] },
      "sales" => { label: "Product sale", steps: [["Sales page", "sales", "low-light"], ["Checkout", "checkout", "low-light-checkout"], ["Thank you", "thank_you", "low-light-thanks"]] },
      "blank" => { label: "Start empty", steps: [] }
    }.freeze

    before_action :set_funnel, only: [:show, :update, :destroy]

    def index
      funnels = Funnels::Funnel.where(site_id: Current.site.id).includes(steps: :page).order(updated_at: :desc)
      render Funnels::IndexPage.new(funnels: funnels, templates: TEMPLATES, creating: params[:new].present?)
    end

    def show
      render Funnels::ShowPage.new(funnel: @funnel, stats: Funnels::Stats.new(@funnel, period: params[:period]), pages: available_pages)
    end

    def create
      template = TEMPLATES.fetch(params[:template].to_s, TEMPLATES["lead"])
      funnel = Funnels::Funnel.new(site: Current.site, name: params[:name].to_s.strip.presence || template[:label])
      Funnels::Funnel.transaction do
        funnel.save!
        pages = template[:steps].map do |(name, kind, _design)|
          page = Current.site.pages.create!(title: "#{funnel.name} · #{name}", author: current_user, template: "landing", status: "draft")
          funnel.steps.create!(name: name, kind: kind, page: page)
          page
        end
        design_pages(pages, template[:steps])
      end
      redirect_to "/plugins/funnels/#{funnel.id}", notice: template[:steps].any? ? "Funnel created with #{template[:steps].size} draft pages. Make them yours, then go live." : "Funnel created."
    rescue ActiveRecord::RecordInvalid => error
      redirect_to "/plugins/funnels", alert: "Couldn't create the funnel: #{error.record.errors.full_messages.to_sentence}"
    end

    def update
      attrs = {}
      attrs[:name] = params[:name].to_s.strip if params.key?(:name)
      attrs[:status] = params[:status].to_s if Funnels::Funnel::STATUSES.include?(params[:status].to_s)
      if attrs[:status] == "live" && @funnel.steps.empty?
        return redirect_to("/plugins/funnels/#{@funnel.id}", alert: "Add a step before going live.")
      end

      if @funnel.update(attrs)
        notice = attrs[:status] == "live" ? "Funnel is live. Visits are counted and forms move people to the next step." : attrs[:status] == "draft" ? "Funnel paused." : "Funnel saved."
        redirect_to "/plugins/funnels/#{@funnel.id}", notice: notice
      else
        redirect_to "/plugins/funnels/#{@funnel.id}", alert: @funnel.errors.full_messages.to_sentence
      end
    end

    def destroy
      @funnel.destroy!
      redirect_to "/plugins/funnels", notice: "Funnel deleted. Its pages are still in Pages."
    end

    private

    # Each page arrives in the funnel's design, with its "next" buttons leading to the step after it.
    def design_pages(pages, steps)
      pages.each_with_index do |page, index|
        design = PageTemplates.find(steps[index][2])
        next unless design

        page.update!(draft_content: PageTemplates.blocks(design, site: Current.site, title: page.title, next_url: pages[index + 1]&.url))
      end
    end

    def set_funnel
      @funnel = Funnels::Funnel.where(site_id: Current.site.id).find(params[:id])
    end

    def available_pages
      taken = Funnels::Step.joins(:funnel).where(funnels_funnels: { site_id: Current.site.id }).pluck(:page_id)
      Current.site.pages.where.not(id: taken).order(:title).select(:id, :title, :status, :slug, :public_path)
    end
  end
end
