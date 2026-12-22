// Where an element's children live in the canvas DOM. Layout layers (Frame, Container, Section,
// Div) are one node: the element itself is the child host. A few composites keep a dedicated host
// (a button's surface, a query loop's item list, a pinned layer's sticky stage); they mark it with
// `data-ink-children`. Searching only direct children first keeps a nested layer's host from being
// mistaken for this one.
export function childHostOf(element) {
    if (!element) return element;
    if (element.hasAttribute?.('data-ink-children')) return element;
    return element.querySelector?.(':scope > [data-ink-children]')
        || element.querySelector?.(':scope > :not([data-ink-element-id]) [data-ink-children]')
        || element;
}
