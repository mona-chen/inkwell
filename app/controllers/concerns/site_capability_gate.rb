# Server-side enforcement for Site#capability?. Navigation/UI hiding is presentation only;
# every controller that performs a capability-gated action must call this concern so a
# customer site receives a clear 403 instead of executing the action.
module SiteCapabilityGate
  extend ActiveSupport::Concern

  class_methods do
    # require_site_capability! :theme_install, only: %i[import]
    def require_site_capability!(capability, only: nil, except: nil)
      before_action(only: only, except: except) { enforce_site_capability!(capability) }
    end
  end

  private

  # Returns true when allowed; otherwise renders 403 and halts the callback chain.
  def enforce_site_capability!(capability, message: nil)
    return true if site_capability_granted?(capability)

    deny_site_capability!(capability, message)
    false
  end

  def site_capability_granted?(capability)
    Current.site&.capability?(capability) == true
  end

  def deny_site_capability!(capability, message = nil)
    detail = message || SiteCapabilities.denied_message(capability, site: Current.site)
    if request.format.json? || request.format.xml? || request.content_type.to_s.include?("json")
      render json: { error: detail, capability: capability.to_s }, status: :forbidden
    else
      render plain: detail, status: :forbidden, content_type: "text/plain"
    end
    false
  end
end
