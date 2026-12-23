import { countIn, patchFor, readPath, replaceIn, textFields } from './pageText.js';

// ⌘F: find words on the page, walk through them on the canvas, and replace one or all of them.
export default class TextFinder {
    constructor(builder) { this.builder = builder; this.runtime = builder.runtime; this.at = 0; this.matches = []; }

    mount() {
        this.bar = document.createElement('form'); this.bar.className = 'ink-text-finder'; this.bar.hidden = true;
        this.bar.setAttribute('role', 'search'); this.bar.setAttribute('aria-label', 'Find text on this page');
        this.bar.innerHTML = `<div><input type="search" name="find" placeholder="Find on this page" aria-label="Find on this page" autocomplete="off"><output aria-live="polite"></output>
            <button type="button" data-step="-1" aria-label="Previous match" title="Previous match">↑</button><button type="submit" data-step="1" aria-label="Next match" title="Next match">↓</button>
            <button type="button" data-case aria-pressed="false" aria-label="Match case" title="Match case">Aa</button><button type="button" data-close aria-label="Close" title="Close">×</button></div>
            <div><input type="text" name="replace" placeholder="Replace with" aria-label="Replace with" autocomplete="off"><button type="button" data-one>Replace</button><button type="button" data-all>Replace all</button></div>`;
        [this.find, this.replacement] = this.bar.querySelectorAll('input'); this.output = this.bar.querySelector('output');
        this.caseButton = this.bar.querySelector('[data-case]');
        this.find.addEventListener('input', () => { this.at = 0; this.refresh(); this.reveal(); });
        this.bar.addEventListener('submit', (event) => { event.preventDefault(); this.step(1); });
        this.bar.querySelector('[data-step="-1"]').addEventListener('click', () => this.step(-1));
        this.caseButton.addEventListener('click', () => { this.caseButton.setAttribute('aria-pressed', String(!this.matchCase)); this.at = 0; this.refresh(); this.reveal(); });
        this.bar.querySelector('[data-close]').addEventListener('click', () => this.hide());
        this.bar.querySelector('[data-one]').addEventListener('click', () => this.replaceOne());
        this.bar.querySelector('[data-all]').addEventListener('click', () => this.replaceAll());
        this.bar.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); this.hide(); }
            if (event.key === 'Enter' && event.shiftKey) { event.preventDefault(); this.step(-1); }
        });
        this.off = this.runtime.events.on('history:change', () => { if (!this.bar.hidden) this.refresh(); });
        (this.builder.viewport?.stage || document.body).appendChild(this.bar);
        return this;
    }

    get matchCase() { return this.caseButton.getAttribute('aria-pressed') === 'true'; }
    show() { this.bar.hidden = false; this.refresh(); this.find.focus(); this.find.select(); }
    hide() { this.bar.hidden = true; }

    fields() {
        const all = []; const visit = (node) => { if (!node.settings?.hidden) { all.push(...textFields(node, this.runtime.elements.get(node.type))); (node.children || []).forEach(visit); } };
        this.runtime.document.data.children.forEach(visit); return all;
    }

    refresh() {
        const query = this.find.value;
        this.matches = this.fields().flatMap((field) => Array.from({ length: countIn(field.value, query, this.matchCase) }, (_, nth) => ({ ...field, nth })));
        this.at = Math.min(this.at, Math.max(0, this.matches.length - 1));
        this.output.textContent = !query ? '' : this.matches.length ? `${this.at + 1} of ${this.matches.length}` : 'None';
        this.bar.querySelectorAll('[data-step],[data-one],[data-all]').forEach((button) => { button.disabled = !this.matches.length; });
    }

    step(by) {
        if (!this.matches.length) return;
        this.at = (this.at + by + this.matches.length) % this.matches.length; this.refresh(); this.reveal();
    }

    reveal() {
        const match = this.matches[this.at]; if (!match) return;
        this.runtime.selection.select(match.id); this.runtime.events.emit('canvas:reveal', { id: match.id });
    }

    write(field, only) {
        const node = this.runtime.document.get(field.id); if (!node || node.settings.locked) return false;
        const value = replaceIn(readPath(node.settings, field.path), this.find.value, this.replacement.value, { matchCase: this.matchCase, only });
        this.runtime.update(field.id, { settings: patchFor(node.settings, field.path, value) }, 'Replace text'); return true;
    }

    replaceOne() {
        const match = this.matches[this.at]; if (!match) return;
        this.write(match, match.nth); this.refresh(); this.reveal(); if (!this.matches.length) this.find.focus();
    }

    replaceAll() {
        const total = this.matches.length; if (!total) return;
        const fields = this.matches.filter((match) => match.nth === 0);
        this.runtime.history.begin(`Replace ${total} ${total === 1 ? 'match' : 'matches'}`);
        const skipped = fields.filter((field) => !this.write(field, null)).length;
        this.runtime.history.commit(); this.refresh();
        this.find.focus();
        this.output.textContent = skipped ? `${skipped} locked` : `${total} replaced`;
    }

    destroy() { this.off?.(); this.bar?.remove(); }
}
