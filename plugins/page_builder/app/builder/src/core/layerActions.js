// What a design tool lets you do to a selection, on top of the runtime: select around the tree,
// cut, hide, lock, reorder, wrap, align. Every change is one undo step and never edits a locked layer.

const topmost = (runtime, ids = [...runtime.selection.selectedIds]) => ids.map((id) => runtime.document.get(id)).filter(Boolean)
    .filter((node) => !runtime.document.pathTo(node.id).slice(0, -1).some((ancestor) => ids.includes(ancestor.id)));
const siblingsOf = (runtime, id) => (runtime.document.parentOf(id) || runtime.document.data).children;
const elementOf = (runtime, id) => runtime.canvas.instances.get(id)?.element;
const styleOf = (element) => element.ownerDocument.defaultView.getComputedStyle(element);
const isPositioned = (element) => ['absolute', 'fixed'].includes(styleOf(element).position);
const px = (size) => ({ size: Math.round(size), unit: 'px' });

export function selectMany(runtime, ids) {
    if (!ids.length) { runtime.selection.clear(); return; }
    ids.forEach((id, index) => { if (index === 0 || !runtime.selection.selectedIds.has(id)) runtime.selection.select(id, { additive: index > 0 }); });
}

export function selectParent(runtime) {
    const { selectedId } = runtime.selection; if (!selectedId) return false;
    const parent = runtime.document.parentOf(selectedId);
    if (parent?.id && runtime.document.get(parent.id)) runtime.selection.select(parent.id); else runtime.selection.clear();
    return true;
}

// Return goes one level in: to every layer inside, or into the words of a text layer.
export function selectChild(runtime) {
    const node = runtime.document.get(runtime.selection.selectedId); if (!node) return false;
    if (node.children?.length) { selectMany(runtime, node.children.map((child) => child.id)); return true; }
    return editText(runtime, node.id);
}

// Straight to the section this layer belongs to; from there, out of the selection.
export function selectTopParent(runtime) {
    const { selectedId } = runtime.selection; if (!selectedId) return false;
    const top = runtime.document.pathTo(selectedId).find((node) => node.id && node.type !== 'page' && runtime.document.get(node.id));
    if (!top || top.id === selectedId) runtime.selection.clear(); else runtime.selection.select(top.id);
    return true;
}

// Forget the names people gave these layers; each is then called after what it is.
export function autoRename(runtime) {
    const nodes = topmost(runtime).filter((node) => node.settings.label); if (!nodes.length) return false;
    runtime.history.begin('Rename automatically');
    nodes.forEach((node) => runtime.update(node.id, { settings: { label: '' } }, 'Rename automatically'));
    runtime.history.commit(); return true;
}

export function fitContent(runtime) {
    const nodes = topmost(runtime).filter((node) => !node.settings.locked); if (!nodes.length) return false;
    runtime.history.begin('Resize to fit');
    nodes.forEach((node) => runtime.update(node.id, { styles: { [runtime.responsive.device]: { base: { width: 'fit-content', height: 'fit-content' } } } }, 'Resize to fit'));
    runtime.history.commit(); return true;
}

export function editText(runtime, id = runtime.selection.selectedId) {
    const node = runtime.document.get(id), element = node && elementOf(runtime, id);
    if (!element || node.settings.locked || !runtime.elements.get(node.type).inlineEditable) return false;
    element.dispatchEvent(new element.ownerDocument.defaultView.MouseEvent('dblclick', { bubbles: false, cancelable: true }));
    return true;
}

export function selectSibling(runtime, step) {
    const { selectedId } = runtime.selection; if (!selectedId) return false;
    const siblings = siblingsOf(runtime, selectedId); const at = siblings.findIndex((node) => node.id === selectedId);
    runtime.selection.select(siblings[(at + step + siblings.length) % siblings.length].id);
    return true;
}

export function selectSiblings(runtime) {
    const { selectedId } = runtime.selection;
    selectMany(runtime, (selectedId ? siblingsOf(runtime, selectedId) : runtime.document.data.children).map((node) => node.id));
}

export function cut(runtime) {
    const { selectedId } = runtime.selection; if (!selectedId) return false;
    runtime.copy(selectedId); runtime.removeMany([selectedId]); return true;
}

export function duplicateSelection(runtime) {
    const nodes = topmost(runtime); if (!nodes.length) return false;
    runtime.history.begin(nodes.length > 1 ? `Duplicate ${nodes.length} layers` : 'Duplicate layer');
    const copies = nodes.map((node) => runtime.duplicate(node.id)?.id).filter(Boolean);
    runtime.history.commit(); selectMany(runtime, copies); return true;
}

// Hide or lock: a mixed selection is turned on first, then off.
export function toggleSetting(runtime, name, on, off) {
    const nodes = topmost(runtime); if (!nodes.length) return false;
    const value = !nodes.every((node) => node.settings[name]);
    runtime.history.begin(value ? on : off);
    nodes.forEach((node) => runtime.update(node.id, { settings: { [name]: value } }, value ? on : off));
    runtime.history.commit(); return true;
}

// Later siblings paint on top, so "front" is the end of the list.
export function reorder(runtime, where) {
    const { selectedId } = runtime.selection; const node = runtime.document.get(selectedId);
    if (!node || node.settings.locked) return false;
    const siblings = siblingsOf(runtime, selectedId), at = siblings.indexOf(node), last = siblings.length - 1;
    const to = { front: last, back: 0, forward: Math.min(last, at + 1), backward: Math.max(0, at - 1) }[where];
    if (to === at) return true;
    runtime.move(selectedId, { parentId: runtime.document.parentOf(selectedId)?.id || null, index: to > at ? to + 1 : to });
    runtime.selection.select(selectedId); return true;
}

const WRAPPERS = {
    frame: { label: 'Frame', base: { display: 'block', position: 'relative' } },
    stack: { label: 'Stack', base: { display: 'flex', 'flex-direction': 'column', gap: { row: 16, column: 16, unit: 'px', linked: true } } },
};

export function canWrap(runtime) {
    const nodes = topmost(runtime); if (!nodes.length || nodes.some((node) => node.settings.locked || ['header', 'footer', 'column', 'site-part'].includes(node.type))) return false;
    const parent = runtime.document.parentOf(nodes[0].id);
    return nodes.every((node) => runtime.document.parentOf(node.id) === parent) && (!parent?.id || !parent.type || runtime.elements.accepts(parent, runtime.create('frame')));
}

export function wrap(runtime, kind = 'frame') {
    if (!canWrap(runtime)) return false;
    const nodes = topmost(runtime);
    // Several freely placed layers need their shared bounds measured; the runtime already does that.
    if (kind === 'frame' && nodes.length > 1) return Boolean(runtime.frameSelection(nodes.map((node) => node.id)));
    const { label, base } = WRAPPERS[kind];
    const parent = runtime.document.parentOf(nodes[0].id), siblings = siblingsOf(runtime, nodes[0].id);
    const ordered = nodes.slice().sort((a, b) => siblings.indexOf(a) - siblings.indexOf(b));
    const index = siblings.indexOf(ordered[0]);
    const styles = structuredClone(base);
    // Side by side stays side by side.
    const rects = ordered.map((node) => elementOf(runtime, node.id)?.getBoundingClientRect());
    if (kind === 'stack' && ordered.length > 1 && rects.every(Boolean) && Math.abs(rects[0].top - rects.at(-1).top) < Math.min(rects[0].height, rects.at(-1).height) / 2) styles['flex-direction'] = 'row';
    const placed = ordered.filter((node) => { const element = elementOf(runtime, node.id); return element && isPositioned(element); });
    const wrapper = runtime.create('frame', { settings: { label } });
    if (placed.length) {
        const parentRect = elementOf(runtime, placed[0].id).offsetParent?.getBoundingClientRect() || { left: 0, top: 0 };
        Object.assign(styles, { position: 'absolute', left: px(Math.min(...rects.map((rect) => rect.left)) - parentRect.left), top: px(Math.min(...rects.map((rect) => rect.top)) - parentRect.top) });
    }
    Object.assign(wrapper.styles.desktop.base, styles);
    runtime.snapshotStep(`Wrap in ${label.toLowerCase()}`, () => {
        wrapper.children = ordered.map((node) => runtime.document.remove(node.id)?.node).filter(Boolean);
        placed.forEach(({ id }) => {
            const child = wrapper.children.find((item) => item.id === id);
            Object.values(child?.styles || {}).forEach((states) => { if (states?.base) ['position', 'left', 'top', 'right', 'bottom'].forEach((name) => { if (name in states.base) states.base[name] = ''; }); });
            if (child) child.styles.desktop.base.position = 'relative';
        });
        runtime.document.insert(wrapper, { parentId: parent?.id || null, index });
    });
    runtime.selection.select(wrapper.id); return true;
}

export const canUnwrap = (runtime, id = runtime.selection.selectedId) => {
    const node = runtime.document.get(id); if (!node?.children?.length || node.settings.locked) return false;
    if (!['frame', 'group', 'div', 'container'].includes(node.type)) return false;
    const parent = runtime.document.parentOf(id);
    return !parent?.type || parent.type === 'page' || node.children.every((child) => runtime.elements.accepts(parent, child));
};

export function unwrap(runtime) {
    const id = runtime.selection.selectedId; if (!canUnwrap(runtime, id)) return false;
    const node = runtime.document.get(id);
    if (node.type === 'group' && node.settings.grouping) return runtime.ungroup(id);
    if (node.type === 'frame' && node.settings.frameSelection) return runtime.unframe(id);
    const parentId = runtime.document.parentOf(id)?.id || null, index = siblingsOf(runtime, id).indexOf(node);
    const ids = node.children.map((child) => child.id);
    runtime.snapshotStep('Remove wrapper', () => {
        const children = runtime.document.remove(id).node.children;
        children.forEach((child, offset) => runtime.document.insert(child, { parentId, index: index + offset }));
    });
    selectMany(runtime, ids); return true;
}

// Align a freely placed layer inside its parent, several of them to each other, and a layer in a
// stack or grid across it. Returns the CSS each layer needs, so the panel can grey out what
// cannot move.
export function alignmentPatches(runtime, edge) {
    const horizontal = ['left', 'center', 'right'].includes(edge);
    const nodes = topmost(runtime).filter((node) => !node.settings.locked && elementOf(runtime, node.id));
    const placed = nodes.filter((node) => isPositioned(elementOf(runtime, node.id)));
    const rects = placed.map((node) => elementOf(runtime, node.id).getBoundingClientRect());
    const [near, far, size] = horizontal ? ['left', 'right', 'width'] : ['top', 'bottom', 'height'];
    const together = placed.length > 1 ? { near: Math.min(...rects.map((rect) => rect[near])), far: Math.max(...rects.map((rect) => rect[far])) } : null;
    return nodes.map((node) => {
        const element = elementOf(runtime, node.id), at = placed.indexOf(node);
        if (at !== -1) {
            const view = element.ownerDocument.defaultView, host = element.offsetParent;
            const frame = host ? host.getBoundingClientRect() : { left: 0, top: 0 };
            const origin = frame[near] + (host ? (horizontal ? host.clientLeft - host.scrollLeft : host.clientTop - host.scrollTop) : 0);
            const extent = host ? (horizontal ? host.clientWidth : host.clientHeight) : (horizontal ? view.innerWidth : view.innerHeight);
            const box = together || { near: origin, far: origin + extent };
            const own = rects[at][size];
            const start = ['left', 'top'].includes(edge) ? box.near : ['right', 'bottom'].includes(edge) ? box.far - own : (box.near + box.far - own) / 2;
            return { id: node.id, patch: { [near]: px(start - origin), [far]: '' } };
        }
        const parent = element.parentElement && styleOf(element.parentElement); if (!parent) return null;
        const row = parent.flexDirection.startsWith('row');
        const value = ['left', 'top'].includes(edge) ? 'flex-start' : ['right', 'bottom'].includes(edge) ? 'flex-end' : 'center';
        if (parent.display.includes('grid')) return { id: node.id, patch: { [horizontal ? 'justify-self' : 'align-self']: value.replace('flex-', '') } };
        if (parent.display.includes('flex') && horizontal !== row) return { id: node.id, patch: { 'align-self': value } };
        return null;
    }).filter(Boolean);
}

export function align(runtime, edge) {
    const patches = alignmentPatches(runtime, edge); if (!patches.length) return false;
    const { device } = runtime.responsive;
    runtime.history.begin(`Align ${edge}`);
    patches.forEach(({ id, patch }) => runtime.update(id, { styles: { [device]: { base: patch } } }, 'Align'));
    runtime.history.commit(); return true;
}

export function distribute(runtime, axis) {
    const horizontal = axis === 'horizontal', [near, size] = horizontal ? ['left', 'width'] : ['top', 'height'];
    const items = topmost(runtime).filter((node) => !node.settings.locked && elementOf(runtime, node.id) && isPositioned(elementOf(runtime, node.id)))
        .map((node) => { const element = elementOf(runtime, node.id); return { id: node.id, element, rect: element.getBoundingClientRect() }; }).sort((a, b) => a.rect[near] - b.rect[near]);
    if (items.length < 3) return false;
    const last = items.at(-1), total = items.reduce((sum, item) => sum + item.rect[size], 0);
    const gap = (last.rect[near] + last.rect[size] - items[0].rect[near] - total) / (items.length - 1);
    let cursor = items[0].rect[near];
    runtime.history.begin('Distribute layers');
    items.forEach((item) => {
        const host = item.element.offsetParent, origin = host ? host.getBoundingClientRect()[near] + (horizontal ? host.clientLeft : host.clientTop) : 0;
        runtime.update(item.id, { styles: { [runtime.responsive.device]: { base: { [near]: px(cursor - origin), [horizontal ? 'right' : 'bottom']: '' } } } }, 'Distribute');
        cursor += item.rect[size] + gap;
    });
    runtime.history.commit(); return true;
}

export function setOpacity(runtime, value) {
    const nodes = topmost(runtime); if (!nodes.length) return false;
    runtime.history.begin(`Set opacity to ${Math.round(value * 100)}%`);
    nodes.forEach((node) => runtime.update(node.id, { styles: { [runtime.responsive.device]: { base: { opacity: value } } } }, 'Opacity'));
    runtime.history.commit(); return true;
}

// ⇧A: a plain frame becomes a stack; anything else is wrapped in one. ⌥⇧A turns it back.
export function autoLayout(runtime, on = true) {
    const node = runtime.document.get(runtime.selection.selectedId); if (!node) return false;
    const container = ['frame', 'div', 'container', 'section'].includes(node.type) && runtime.selection.selectedIds.size === 1;
    if (!container) return on ? wrap(runtime, 'stack') : false;
    runtime.update(node.id, { styles: { [runtime.responsive.device]: { base: on ? { display: 'flex', 'flex-direction': 'column' } : { display: 'block' } } } }, on ? 'Add stack layout' : 'Remove stack layout');
    return true;
}
