module Admin
  # Floating bulk bar: hidden until at least one row is selected, then it rises at the
  # bottom of the list with the count, the action and Apply (Convert pattern).
  class BulkActions < ApplicationComponent
    def initialize(kind:, status:, q:)
      @kind, @status, @q = kind, status, q
    end

    def view_template
      form_with(url: "/admin/#{@kind}/bulk", method: :post, id: "bulk-content-form", class: "ink-bulkbar", hidden: true, data: { bulk_selection_target: "bar", action: "submit->bulk-selection#confirm" }) do |form|
        form.hidden_field :status, value: @status
        form.hidden_field :q, value: @q
        span(class: "ink-bulkbar__count", data: { bulk_selection_target: "count" }, aria: { live: "polite" }) { "0 selected" }
        label(class: "sr-only", for: "bulk-action") { "Bulk action" }
        options = [["Choose an action", ""], [@kind == "pages" ? "Publish Builder version" : "Publish", "publish"], ["Unpublish", "draft"], ["Move to trash", "trash"]]
        options.insert(2, ["Publish original imports", "publish_original"]) if @kind == "pages" && Current.site&.capability?(:raw_html_server)
        options = [["Choose an action", ""], ["Restore as drafts", "restore"], ["Delete permanently", "delete"]] if @status == "trashed"
        form.select :bulk_action, options, {}, id: "bulk-action", required: true, class: "ink-filter", data: { bulk_selection_target: "action", ink_raw: true }
        render Button.new("Apply", type: :submit, variant: :primary, size: :sm, data: { bulk_selection_target: "submit" })
        button(type: "button", class: "ink-dialog__close", aria: { label: "Clear selection" }, data: { action: "bulk-selection#clear" }) { render Icon.new(:x, size: :sm) }
      end
    end
  end
end
