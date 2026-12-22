# frozen_string_literal: true

module Admin
  # Everyone who can sign in to this site. Per-person actions (change role, deactivate,
  # delete) live in each row's menu; adding someone opens a dialog.
  class UsersPage < ApplicationComponent
    def initialize(users:, roles:, current_user:, site: nil)
      @users = users
      @roles = roles
      @current_user = current_user
      @site = site || Current.site
    end

    def view_template
      render PageHeader.new(title: "Users", count: @users.size, description: "People who can sign in to this site and what each of them can do.") do |header|
        header.actions { render DialogTrigger.new("Add user", dialog: "new-user-dialog", icon: :user_plus) }
      end

      if @users.empty?
        render EmptyState.new(title: "No users yet", description: "Add the first person who should be able to sign in.", icon: :users)
      else
        div(class: "ink-table-card") do
          div(class: "ink-table-scroll") do
            table(class: "ink-table") do
              thead do
                tr do
                  th { "Name" }
                  th { "Role" }
                  th { "Status" }
                  th(class: "is-num") { "Posts" }
                  th { "Joined" }
                  th(class: "is-actions") { span(class: "sr-only") { "Actions" } }
                end
              end
              tbody { @users.each { |user| render_row(user) } }
            end
          end
        end
      end

      render_new_user_dialog
    end

    private

    def post_counts
      @post_counts ||= @site.posts.where(author_id: @users.map(&:id)).group(:author_id).count
    end

    def render_row(user)
      tr do
        td do
          render NameCell.new(
            title: "#{user.name}#{" (you)" if user == @current_user}",
            href: admin_profile_path(author: user == @current_user ? nil : user.to_param),
            subtitle: user.email,
            initials: user.name.to_s.split.map { |w| w[0] }.first(2).join.upcase
          )
        end
        td(class: "is-muted") { user.role&.name.to_s.titleize.presence || "—" }
        td { render StatusBadge.new(user.deactivated? ? "deactivated" : "active") }
        td(class: "is-num is-muted") { post_counts.fetch(user.id, 0).to_s }
        td(class: "is-muted") { user.created_at.strftime("%b %-d, %Y") }
        td(class: "is-actions") { render_menu(user) }
      end
    end

    def render_menu(user)
      render RowMenu.new(id: "user-#{user.id}", label: "Actions for #{user.name}") do |menu|
        menu.link("View profile", admin_profile_path(author: user == @current_user ? nil : user.to_param), icon: :user)
        next if user == @current_user

        assignable_roles.reject { |role| role.id == user.role_id }.each do |role|
          menu.action("Make #{role.name.titleize.downcase.then { |n| %w[a e i o u].include?(n[0]) ? "an #{n}" : "a #{n}" }}", admin_user_path(user), method: :patch, icon: :shield, params: { role_id: role.id })
        end
        menu.separator
        if user.deactivated?
          menu.action("Reactivate", reactivate_admin_user_path(user), icon: :user_check)
        else
          menu.action("Deactivate", deactivate_admin_user_path(user), icon: :user_x, confirm: "Deactivate #{user.name}? They won't be able to sign in.")
        end
        menu.action("Delete", admin_user_path(user), method: :delete, icon: :trash_2, danger: true, confirm: "Permanently delete #{user.name}? Their posts keep their content.")
      end
    end

    def assignable_roles
      @assignable_roles ||= @current_user.admin? ? @roles : @roles.reject { |role| role.name == "admin" }
    end

    def render_new_user_dialog
      render Dialog.new(id: "new-user-dialog", title: "Add user", description: "They can sign in straight away with the temporary password you set.") do
        form_with(url: admin_users_path, method: :post, class: "ink-dialog__form") do |f|
          div(class: "ink-fields") do
            div(class: "ink-field") do
              f.label :name, "Name", class: "ink-label"
              f.text_field :name, required: true, autocomplete: "off"
            end
            div(class: "ink-field") do
              f.label :email, "Email", class: "ink-label"
              f.email_field :email, required: true, autocomplete: "off"
            end
            div(class: "ink-fields ink-fields--2") do
              div(class: "ink-field") do
                f.label :password, "Temporary password", class: "ink-label"
                f.password_field :password, required: true, autocomplete: "new-password"
              end
              div(class: "ink-field") do
                f.label :role_id, "Role", class: "ink-label"
                f.select :role_id, assignable_roles.map { |r| [r.name.titleize, r.id] }, { selected: assignable_roles.find { |r| r.name == "editor" }&.id }
              end
            end
          end
          div(class: "ink-dialog__footer") do
            render Button.new("Cancel", variant: :default, data: { action: "ink-dialog#close" })
            render Button.new("Add user", type: :submit, variant: :primary)
          end
        end
      end
    end
  end
end
