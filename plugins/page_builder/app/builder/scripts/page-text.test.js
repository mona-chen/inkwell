const test = require('node:test');
const assert = require('node:assert/strict');

test('text is found and replaced between tags, never inside them', async () => {
    const { countIn, replaceIn } = await import('../src/core/pageText.js');
    const html = '<p class="farm">Farm fresh, <b>farm</b> to door {{ farm.name }}</p>';
    assert.equal(countIn(html, 'farm'), 2); assert.equal(countIn(html, 'farm', true), 1); assert.equal(countIn('a.b', '.'), 1); assert.equal(countIn('x', ''), 0);
    assert.equal(replaceIn(html, 'farm', 'R&D'), '<p class="farm">R&amp;D fresh, <b>R&amp;D</b> to door {{ farm.name }}</p>');
    assert.equal(replaceIn('one one one', 'one', '$&2', { only: 1 }), 'one $&2 one');
});

test('fields come from words only, and a repeater item is written back in place', async () => {
    const { patchFor, readPath, textFields } = await import('../src/core/pageText.js');
    const definition = { controls: [{ name: 'text', type: 'text' }, { name: 'cssId', type: 'text' }, { name: 'link', type: 'url' }, { name: 'items', type: 'repeater', fields: [{ name: 'question', type: 'text' }] }] };
    const settings = { text: 'Hi', cssId: 'hi', link: '/hi', items: [{ question: 'Hi?', open: true }, { question: 'Bye?' }] };
    const fields = textFields({ id: 'n', settings }, definition);
    assert.deepEqual(fields.map((field) => field.path), [['text'], ['items', 0, 'question'], ['items', 1, 'question']]);
    assert.equal(readPath(settings, fields[1].path), 'Hi?');
    assert.deepEqual(patchFor(settings, fields[1].path, 'Yo?'), { items: [{ question: 'Yo?', open: true }, { question: 'Bye?' }] });
    assert.equal(settings.items[0].question, 'Hi?', 'the original is untouched, so undo works');
});

test('masonry packs into columns, one on phones unless chosen, and can be turned off per screen', async () => {
    const { masonryPlan, masonryRules } = await import('../src/core/masonry.js');
    const plan = (styles) => masonryPlan(styles).map((entry) => (entry.active ? entry.columns : 0));
    assert.deepEqual(plan({ desktop: { base: { display: 'masonry', 'masonry-columns': 4 } }, tablet: { base: { 'masonry-columns': 2 } } }), [4, 2, 1]);
    assert.deepEqual(plan({ desktop: { base: { display: 'masonry' } }, mobile: { base: { 'masonry-columns': 2 } } }), [3, 3, 2]);
    assert.deepEqual(plan({ desktop: { base: { display: 'masonry' } }, mobile: { base: { display: 'flex' } } }), [3, 3, 0]);
    assert.deepEqual(plan({ desktop: { base: { display: 'grid' } } }), [0, 0, 0]);
    const css = masonryRules('.x', { desktop: { base: { display: 'masonry', gap: '20px 8px' } } }, { tablet: 1024, mobile: 767 }, String);
    assert.match(css, /^@media \(min-width:1025px\)\{\.x\{display:block;column-count:3\}\.x>\.ink-element\{break-inside:avoid;margin-top:0;margin-bottom:20px\}\}/);
});
