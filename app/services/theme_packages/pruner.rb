module ThemePackages
  # Theme repository installs are immutable directories keyed by commit SHA. Every
  # sync writes a new one and nothing used to remove the old ones, so a single
  # repository accumulated ~168MB per release on disk (four releases = 671MB in
  # production). Keep the live release, the previous one for rollback, and anything
  # the database still points at; delete the rest.
  class Pruner
    KEEP_RECENT = 2

    def self.call(source, keep: KEEP_RECENT)
      new(source, keep: keep).call
    end

    def initialize(source, keep: KEEP_RECENT)
      @source = source
      @keep = keep
    end

    def call
      prefix = "github-#{@source.id.to_s(36)}-"
      themes_root = Rails.root.join("app/themes")
      candidates = Dir.children(themes_root).select do |entry|
        entry.start_with?(prefix) && File.directory?(themes_root.join(entry))
      end
      return [] if candidates.empty?

      survivors = candidates
        .sort_by { |entry| File.mtime(themes_root.join(entry)) }
        .reverse
        .first(@keep)
      keep_set = (protected_slugs(prefix) + survivors).uniq

      removed = []
      candidates.each do |slug|
        next if keep_set.include?(slug)

        path = themes_root.join(slug)
        # A theme installed seconds ago may still be serving a request; never race a live deploy.
        next if Time.current - File.mtime(path) < 10.minutes

        FileUtils.rm_rf(path)
        removed << slug
        Rails.logger.info("[ThemePackages::Pruner] removed #{slug}")
      end

      record_removals(removed) if removed.any?
      removed
    end

    private

    def protected_slugs(prefix)
      slugs = [@source.installed_slug, @source.activation_base_slug]
      slugs += Site.where("active_theme LIKE ?", "#{prefix}%").pluck(:active_theme)
      slugs.compact.uniq
    end

    def record_removals(removed)
      releases = Array(@source.releases)
      remaining = releases.reject { |release| removed.include?(release["slug"]) }
      return if remaining.length == releases.length

      @source.update_columns(releases: remaining)
    end
  end
end
