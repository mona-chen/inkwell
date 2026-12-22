const test = require('node:test');
const assert = require('node:assert/strict');

test('a copy keeps the variant it shows when the design is pushed', async () => {
    const { instantiate, designFrom, keyed } = await import('../src/core/components.js');
    const root = { id: 'a', type: 'container', settings: { stateNames: ['default', 'featured'], state: 'default' }, styles: {}, children: [
        { id: 'b', type: 'heading', settings: { text: 'Plan' }, styles: { desktop: { 'state:featured': { color: '#fff' } } } },
    ] };
    const design = designFrom(keyed(root));
    const copy = instantiate(design, 'cmp_v');
    copy.settings.state = 'featured';
    const updated = instantiate(structuredClone(design), 'cmp_v', copy);
    assert.equal(updated.settings.state, 'featured');
    const removed = structuredClone(design); removed.settings.stateNames = ['default'];
    assert.equal(instantiate(removed, 'cmp_v', copy).settings.state, 'default', 'a variant the design dropped is not kept');
});

test('layers find the nearest variant provider above them', async () => {
    const { stateProvidersAbove } = await import('../src/core/states.js');
    const outer = { id: 'o', type: 'container', settings: { stateNames: ['monthly', 'yearly'] } };
    const inner = { id: 'i', type: 'container', settings: { stateNames: ['open'] } };
    const leaf = { id: 'l', type: 'heading', settings: {} };
    const document = { pathTo: () => [outer, inner, leaf] };
    const registry = { get: () => ({}) };
    const providers = stateProvidersAbove(document, registry, 'l');
    assert.deepEqual(providers.map((entry) => entry.node.id), ['i', 'o']);
    assert.deepEqual(providers[1].names, ['monthly', 'yearly']);
    assert.deepEqual(stateProvidersAbove({ pathTo: () => [leaf] }, registry, 'l'), []);
});
