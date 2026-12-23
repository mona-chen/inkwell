const test = require('node:test');
const assert = require('node:assert/strict');

test('components keep each copy\'s content and share the design', async () => {
    const { instantiate, designFrom, keyed, detached, CONTENT_FIELDS } = await import('../src/core/components.js');
    const root = { id: 'a', type: 'container', settings: { cssClasses: 'card' }, styles: { desktop: { base: { padding: '8px' } } }, children: [
        { id: 'b', type: 'heading', settings: { text: 'Main words' }, styles: {} },
    ] };
    const design = designFrom(keyed(root));
    assert.equal(design.id, undefined);
    const copy = instantiate(design, 'cmp_1');
    assert.equal(copy.settings.componentId, 'cmp_1');
    assert.equal(copy.children[0].settings.text, 'Main words');
    copy.children[0].settings.text = 'Copy words';
    const changed = structuredClone(design); changed.styles.desktop.base.padding = '24px';
    const updated = instantiate(changed, 'cmp_1', copy);
    assert.equal(updated.id, copy.id, 'copy keeps its id');
    assert.equal(updated.children[0].id, copy.children[0].id, 'layers keep their ids');
    assert.equal(updated.children[0].settings.text, 'Copy words', 'content override survives');
    assert.equal(updated.styles.desktop.base.padding, '24px', 'design change arrives');
    assert.ok(CONTENT_FIELDS.includes('text'));
    const plain = detached(updated);
    assert.equal(plain.settings.componentId, undefined);
    assert.equal(plain.children[0].settings.componentKey, undefined);
});

test('a page catches up with the site library and keeps each copy\'s content', async () => {
    const { syncWithSite, instantiate } = await import('../src/core/components.js');
    const oldDesign = { type: 'container', settings: { componentKey: 'r' }, styles: { desktop: { base: { padding: '8px' } } }, children: [{ type: 'heading', settings: { componentKey: 'h', text: 'Default' }, styles: {} }] };
    const copy = instantiate(oldDesign, 'cmp_a', null, 1);
    copy.children[0].settings.text = 'This page’s words';
    const data = { settings: { components: { cmp_a: { id: 'cmp_a', name: 'Card', tree: oldDesign, version: 1 }, cmp_local: { id: 'cmp_local', name: 'Mine', tree: oldDesign } } }, children: [{ id: 's', type: 'section', settings: {}, styles: {}, children: [copy, instantiate(oldDesign, 'cmp_local')] }] };
    const newDesign = structuredClone(oldDesign); newDesign.styles.desktop.base.padding = '40px';
    const unshared = syncWithSite(data, [{ id: 'cmp_a', name: 'Card', tree: newDesign, version: 3 }]);
    const synced = data.children[0].children[0];
    assert.deepEqual(unshared, ['cmp_local']);
    assert.equal(synced.styles.desktop.base.padding, '40px');
    assert.equal(synced.children[0].settings.text, 'This page’s words');
    assert.equal(synced.settings.componentVersion, 3);
    assert.equal(synced.id, copy.id);
    assert.equal(data.settings.components.cmp_a.version, 3);
});

test('a design nobody placed and the site does not have is not shared again', async () => {
    const { syncWithSite, instantiate } = await import('../src/core/components.js');
    const design = { type: 'container', settings: { componentKey: 'r' }, styles: {} };
    const entry = (id) => ({ id, name: id, tree: design });
    const data = { settings: { components: { cmp_deleted: entry('cmp_deleted'), cmp_nested: entry('cmp_nested') } }, children: [{ id: 's', type: 'section', settings: {}, styles: {}, children: [instantiate(design, 'cmp_nested')] }] };
    assert.deepEqual(syncWithSite(data, [{ ...entry('cmp_site'), version: 1 }]), ['cmp_nested']);
    assert.deepEqual(Object.keys(data.settings.components).sort(), ['cmp_nested', 'cmp_site']);
});
