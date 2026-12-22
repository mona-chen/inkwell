module Ink
  # A modal form. Create flows (new user, new category, new widget, upload) open here instead
  # of being pasted at the bottom of a list. Open it with Ink::DialogTrigger.
  class Dialog < Component
    def initialize(id:, title:, description: nil, open: false)
      @id = id
      @title = title
      @description = description
      @open = open
    end

    def view_template(&block)
      dialog(id: @id, class: "ink-dialog", aria: { labelledby: "#{@id}-title" }, data: { controller: "ink-dialog", action: "click->ink-dialog#backdrop", ink_dialog_open_value: @open }) do
        div(class: "ink-dialog__head") do
          div do
            h2(class: "ink-dialog__title", id: "#{@id}-title") { @title }
            p(class: "ink-dialog__description") { @description } if @description.present?
          end
          button(type: "button", class: "ink-dialog__close", aria: { label: "Close" }, data: { action: "ink-dialog#close" }) { render Ink::Icon.new(:x, size: :sm) }
        end
        block&.call(self)
      end
    end
  end

  class DialogTrigger < Component
    def initialize(text, dialog:, variant: :primary, icon: :plus, size: :md)
      @text = text
      @dialog = dialog
      @variant = variant
      @icon = icon
      @size = size
    end

    def view_template
      render Ink::Button.new(@text, variant: @variant, icon: @icon, size: @size, data: { controller: "ink-dialog-trigger", action: "ink-dialog-trigger#open", ink_dialog_trigger_target_value: @dialog })
    end
  end
end
