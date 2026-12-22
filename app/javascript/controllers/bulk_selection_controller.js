import { Controller } from "@hotwired/stimulus"

// Row selection for content lists. The bulk bar stays hidden until something is selected.
export default class extends Controller {
  static targets = ["all", "item", "count", "submit", "action", "bar"]
  connect() { this.refresh() }
  toggleAll() { this.itemTargets.forEach(item => { item.checked = this.allTarget.checked }); this.refresh() }
  clear() { this.itemTargets.forEach(item => { item.checked = false }); this.refresh() }
  refresh() {
    const count = this.itemTargets.filter(item => item.checked).length
    if (this.hasCountTarget) this.countTarget.textContent = `${count} selected`
    if (this.hasAllTarget) {
      this.allTarget.checked = count > 0 && count === this.itemTargets.length
      this.allTarget.indeterminate = count > 0 && count < this.itemTargets.length
    }
    if (this.hasSubmitTarget) this.submitTarget.disabled = count === 0
    if (this.hasBarTarget) this.barTarget.hidden = count === 0
    this.itemTargets.forEach(item => item.closest("[data-content-row]")?.classList.toggle("is-selected", item.checked))
  }
  confirm(event) {
    const count = this.itemTargets.filter(item => item.checked).length
    if (!count) { event.preventDefault(); return }
    const action = this.actionTarget.value
    const messages = { publish_original: `Publish the captured original for ${count} selected pages? The original websites will become public; Builder drafts will be kept.`, delete: `Permanently delete ${count} selected items? This cannot be undone.`, trash: `Move ${count} selected items to trash? You can restore them later.`, publish: `Publish ${count} selected items? They will become visible on your site.`, draft: `Unpublish ${count} selected items? They will no longer be visible on your site.` }
    if (messages[action] && !window.confirm(messages[action])) event.preventDefault()
  }
}
