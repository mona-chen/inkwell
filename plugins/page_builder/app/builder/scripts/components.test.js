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
