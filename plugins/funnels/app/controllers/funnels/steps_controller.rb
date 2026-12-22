module Funnels
  class StepsController < Admin::BaseController
    before_action :set_funnel
    before_action :set_step, only: [:update, :destroy, :move]

    def create
      kind = Funnels::Step::KINDS.key?(params[:kind].to_s) ? params[:kind].to_s : "landing"
      name = params[:name].to_s.strip.presence || Funnels::Step::KINDS[kind]
      Funnels::Step.transaction do
        page = if params[:page_id].present? && params[:page_id] != "new"
          Current.site.pages.find(params[:page_id])
        else
          Current.site.pages.create!(title: "#{@funnel.name} · #{name}", author: current_user, template: "default", status: "draft")
        end
        @funnel.steps.create!(name: name, kind: kind, page: page)
      end
      redirect_to back_path, notice: "Step added."
    rescue ActiveRecord::RecordInvalid => error
      redirect_to back_path, alert: "Couldn't add the step: #{error.record.errors.full_messages.to_sentence}"
    end

    def update
      attrs = { name: params[:name].to_s.strip.presence || @step.name }
      attrs[:kind] = params[:kind].to_s if Funnels::Step::KINDS.key?(params[:kind].to_s)
      @step.update(attrs) ? redirect_to(back_path, notice: "Step saved.") : redirect_to(back_path, alert: @step.errors.full_messages.to_sentence)
    end

    def move
      steps = @funnel.steps.to_a
      index = steps.index(@step)
      target = params[:direction] == "up" ? index - 1 : index + 1
      if target >= 0 && target < steps.size
        steps[index], steps[target] = steps[target], steps[index]
        Funnels::Step.transaction do
          steps.each_with_index { |step, i| step.update_column(:position, -(i + 1)) }
          steps.each_with_index { |step, i| step.update_column(:position, i + 1) }
        end
      end
      redirect_to back_path
    end

    def destroy
      @step.destroy!
      @funnel.renumber!
      redirect_to back_path, notice: "Step removed. Its page is still in Pages."
    end

    private

    def set_funnel
      @funnel = Funnels::Funnel.where(site_id: Current.site.id).find(params[:funnel_id])
    end

    def set_step
      @step = @funnel.steps.find(params[:id])
    end

    def back_path = "/plugins/funnels/#{@funnel.id}"
  end
end
