require "rails_helper"
require "open3"

RSpec.describe "uploaded themes" do
  it "don't stop the app from starting, whatever their folder is called" do
    folder = Rails.root.join("app/themes/github-1-boot-spec")
    FileUtils.mkdir_p(folder.join("layouts"))
    folder.join("layouts/theme.rb").write("raise 'theme code must not load'")

    output, status = Open3.capture2e({ "RAILS_ENV" => "test" }, "bin/rails", "runner", "Rails.application.eager_load!", chdir: Rails.root.to_s)
    expect(status).to be_success, output.last(800)
  ensure
    FileUtils.rm_rf(folder)
  end
end
