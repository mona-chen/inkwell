// The shared command list and the layer actions behind it: keys never clash, and wrapping,
// unwrapping, reordering and hiding change the tree exactly once per undo step.
const assert = require('node:assert/strict'); const fs = require('node:fs'); const path = require('node:path'); const test = require('node:test');
const read = (name) => fs.readFileSync(path.join(__dirname, '../src/core', name), 'utf8');
const url = (source) => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const actionsUrl = url(read('layerActions.js'));
globalThis.self ??= globalThis; // The shape library behind the merge commands looks for a browser or worker global.
const loadCommands = () => import('../src/core/editorCommands.js');

function fakeRuntime() {
    const node = (id, extra = {}) => ({ id, type: 'frame', settings: {}, styles: { desktop: { base: {} } }, children: [], ...extra });
    const data = { type: 'page', children: [node('root', { children: [node('a'), node('b'), node('c')] })] };
    const find = (id, list = data.children, parent = data) => { for (const item of list) { if (item.id === id) return { item, parent, list }; const hit = find(id, item.children, item); if (hit) return hit; } return null; };
    const document = {
        data, get: (id) => find(id)?.item || null, parentOf: (id) => { const parent = find(id)?.parent; return parent === data ? null : parent || null; },
        pathTo(id) { const out = []; let item = this.get(id); while (item) { out.unshift(item); item = this.parentOf(item.id); } return out; },
        remove(id) { const hit = find(id); hit.list.splice(hit.list.indexOf(hit.item), 1); return { node: hit.item }; },
        insert(item, { parentId, index }) { (parentId ? this.get(parentId).children : data.children).splice(index, 0, item); },
    };
    const selection = { selectedIds: new Set(), selectedId: null, select(id, { additive = false } = {}) { if (!additive) this.selectedIds.clear(); this.selectedIds.add(id); this.selectedId = id; }, clear() { this.selectedIds.clear(); this.selectedId = null; } };
    const steps = []; let made = 0;
    return {
        document, selection, steps, canvas: { instances: new Map() }, responsive: { device: 'desktop' }, elements: { accepts: () => true, get: () => ({}) },
        history: { begin: (label) => steps.push(label), commit() {} }, snapshotStep(label, run) { steps.push(label); run(); }, create: (type, props = {}) => node(`new${made += 1}`, { type, ...props }),
        update: (id, patch) => { Object.assign(document.get(id).settings, patch.settings); }, order: () => document.get('root').children.map((item) => item.id),
        move(id, { parentId, index }) { const list = document.get(parentId).children; const from = list.findIndex((item) => item.id === id); const [item] = list.splice(from, 1); list.splice(from < index ? index - 1 : index, 0, item); },
    };
}

test('every shortcut belongs to one command and every command has a label', async () => {
    const { createCommands, GROUPS } = await loadCommands();
    const commands = createCommands({ runtime: fakeRuntime() }); const owner = new Map();
    commands.forEach((command) => {
        assert.ok(GROUPS.includes(command.group), command.id);
        command.keys.forEach((key) => { assert.equal(owner.get(key), undefined, `${key}: ${owner.get(key)} and ${command.id}`); owner.set(key, command.id); });
    });
});

test('merging is offered only for two or more shapes, and pen has its own key', async () => {
    const { createCommands } = await loadCommands(); const runtime = fakeRuntime(); const find = (id) => createCommands({ runtime }).find((command) => command.id === id);
    runtime.selection.select('a'); assert.equal(find('unite').when(), false); runtime.selection.select('b', { additive: true }); assert.equal(find('unite').when(), true);
    runtime.document.get('b').type = 'heading'; assert.equal(find('unite').when(), false);
    assert.deepEqual(find('pen-tool').keys, ['p']); assert.deepEqual(find('preview').keys, ['mod+p']);
});

test('keys are read by letter, or by position when Option changes the character', async () => {
    const { keyOf } = await loadCommands(); const press = (props) => keyOf({ key: '', code: '', metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...props });
    assert.equal(press({ key: 'å', code: 'KeyA', altKey: true }), 'alt+a');
    assert.equal(press({ key: 'D', code: 'KeyD', metaKey: true, shiftKey: true }), 'mod+shift+d');
    assert.equal(press({ key: '!', code: 'Digit1', shiftKey: true }), 'shift+1');
    assert.equal(press({ key: '?', code: 'Slash', shiftKey: true }), '?');
    assert.equal(press({ key: 'q', code: 'KeyA' }), 'q', 'a French keyboard follows its letters');
});

test('wrap and remove wrapper are opposites, and keep the order of the layers', async () => {
    const actions = await import(actionsUrl); const runtime = fakeRuntime();
    runtime.selection.select('c'); runtime.selection.select('b', { additive: true });
    assert.equal(actions.wrap(runtime, 'stack'), true);
    assert.deepEqual(runtime.document.get('new2')?.children.map((item) => item.id) || runtime.document.get(runtime.selection.selectedId).children.map((item) => item.id), ['b', 'c']);
    assert.equal(actions.unwrap(runtime), true);
    assert.deepEqual(runtime.order(), ['a', 'b', 'c']); assert.equal(runtime.steps.length, 2);
});

test('layers move to the front and back, and a mixed selection hides first', async () => {
    const actions = await import(actionsUrl); const runtime = fakeRuntime();
    runtime.selection.select('a'); actions.reorder(runtime, 'front'); assert.deepEqual(runtime.order(), ['b', 'c', 'a']);
    actions.reorder(runtime, 'backward'); assert.deepEqual(runtime.order(), ['b', 'a', 'c']);
    actions.reorder(runtime, 'back'); assert.deepEqual(runtime.order(), ['a', 'b', 'c']);
    runtime.document.get('a').settings.hidden = true; runtime.selection.select('b', { additive: true });
    actions.toggleSetting(runtime, 'hidden', 'Hide layer', 'Show layer');
    assert.deepEqual(['a', 'b'].map((id) => runtime.document.get(id).settings.hidden), [true, true]);
});

test('locked layers cannot be wrapped or reordered', async () => {
    const actions = await import(actionsUrl); const runtime = fakeRuntime();
    runtime.document.get('a').settings.locked = true; runtime.selection.select('a');
    assert.equal(actions.canWrap(runtime), false); assert.equal(actions.reorder(runtime, 'front'), false);
});
