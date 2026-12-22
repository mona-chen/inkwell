import { Controller } from "@hotwired/stimulus"

// Positions a row menu's popover panel beside its trigger (popovers render in the top layer,
// so they escape the table card's overflow) and keeps aria-expanded in step.
export default class extends Controller {
  static targets = ["trigger", "panel"]

  toggled(event) {
    const open = event.newState === "open"
    this.triggerTarget.setAttribute("aria-expanded", open ? "true" : "false")
    if (open) this.place()
  }

  // A menu link pointing at "#some-dialog" opens that dialog instead of navigating.
  connect() {
    this.panelTarget.addEventListener("click", (event) => {
      const link = event.target.closest('a[href^="#"]')
      const dialog = link && document.getElementById(link.getAttribute("href").slice(1))
      if (!dialog || dialog.tagName !== "DIALOG") return
      event.preventDefault()
      this.panelTarget.hidePopover?.()
      dialog.showModal()
      dialog.querySelector("input:not([type=hidden]), select, textarea")?.focus()
    })
  }

  place() {
    const rect = this.triggerTarget.getBoundingClientRect()
    const panel = this.panelTarget
    const width = panel.offsetWidth || 188
    const height = panel.offsetHeight || 160
    const below = rect.bottom + 6 + height <= window.innerHeight
    panel.style.top = `${below ? rect.bottom + 6 : Math.max(8, rect.top - height - 6)}px`
    panel.style.left = `${Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))}px`
  }
}
