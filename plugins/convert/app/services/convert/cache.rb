# frozen_string_literal: true

module Convert
  # Rails.cache backed by Solid Cache in production and MemoryStore in development. The
  # test environment uses a null_store by default, which would disable SSO nonce replay
  # protection and event rate limiting; fall back to a process-local MemoryStore there so
  # those security controls behave identically in tests and can be exercised without
  # global cache configuration changes.
  module Cache
    LOCK = Mutex.new

    module_function

    def store
      current = Rails.cache
      return current unless current.is_a?(ActiveSupport::Cache::NullStore)

      LOCK.synchronize { @fallback ||= ActiveSupport::Cache::MemoryStore.new }
    end

    def reset_fallback!
      LOCK.synchronize { @fallback = nil }
    end
  end
end
