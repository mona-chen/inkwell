// Emphasis inside one line of text: *words* become <em class="ink-em">, styled by the element's
// Emphasis part (an italic serif in a sans headline, an accent colour). The setting stays a plain
// string and the DOM is built from text nodes, so no markup from the text is ever parsed as HTML.
export function appendEmphasis(element, value) {
    const source = String(value ?? '');
    const doc = element.ownerDocument;
    const pattern = /\*([^*\n]+)\*/g;
    let last = 0; let match;
    while ((match = pattern.exec(source))) {
        if (match.index > last) element.appendChild(doc.createTextNode(source.slice(last, match.index)));
        const em = doc.createElement('em'); em.className = 'ink-em'; em.textContent = match[1]; element.appendChild(em);
        last = match.index + match[0].length;
    }
    if (last < source.length || !source) element.appendChild(doc.createTextNode(source.slice(last)));
    return element;
}
// The inverse, for inline editing: emphasis (and an italic the author typed with Cmd+I) becomes
// *words* again, so a double-click edit never drops the markers.
export function readEmphasis(element) {
    let out = '';
    element.childNodes.forEach((child) => {
        if (child.nodeType === 3) out += child.textContent;
        else if (child.nodeType === 1 && !child.dataset?.inkEditorOnly) {
            const inner = readEmphasis(child);
            out += (child.matches?.('em, i, .ink-em') && inner.trim()) ? `*${inner}*` : inner;
        }
    });
    return out;
}
