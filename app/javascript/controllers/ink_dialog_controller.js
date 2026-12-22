import { Controller } from "@hotwired/stimulus"

// A native <dialog> used as a modal form. Opens on connect when the server re-renders it
// with errors, closes on its × button, Escape (native) or a click on the backdrop.
export default class extends Controller {
  static values = { open: Boolean }

  connect() { if (this.openValue && !this.element.open) this.element.showModal() }
  open() { if (!this.element.open) this.element.showModal(); this.element.querySelector("input:not([type=hidden]), select, textarea")?.focus() }
  close() { this.element.close() }
  backdrop(event) { if (event.target === this.element) this.element.close() }
}
