namespace :builder do
  desc "Convert stored ERB Builder content back to {{ }} tokens (dry run by default; APPLY=1 writes)"
  task liquid_migrate: :environment do
    apply = ActiveModel::Type::Boolean.new.cast(ENV["APPLY"])
    report = PageBuilder::ErbToTokens.migrate!(apply: apply)

    puts "#{report[:dry_run] ? 'DRY RUN' : 'APPLIED'} builder liquid migration"
    puts "scanned records: #{report[:scanned]}"
    puts "records with convertible content: #{report[:changed]}"
    puts "fields changed: #{report[:changes].size}"
    report[:changes].first(20).each do |change|
      puts "  #{change['type']}##{change['id']} #{change['field']}"
    end
    puts "  … #{report[:changes].size - 20} more" if report[:changes].size > 20

    if report[:unmatched].any?
      puts "records with remaining unmatched ERB (left as inert text):"
      report[:unmatched].each do |entry|
        field = entry["field"] ? " #{entry['field']}" : ""
        puts "  #{entry['type']}##{entry['id']}#{field}"
      end
    else
      puts "no unmatched ERB remained"
    end
    puts "run again with APPLY=1 to persist these changes" if report[:dry_run]
  end
end
