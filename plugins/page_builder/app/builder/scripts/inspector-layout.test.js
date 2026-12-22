const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const load = () => import('data:text/javascript;base64,' + Buffer.from(fs.readFileSync(path.join(__dirname, '../src/core/inspectorLayout.js'), 'utf8')).toString('base64'));
const style = (section, name, extra = {}) => ({ tab: 'advanced', target: 'styles', section, name, type: 'text', label: name, ...extra });
const controls = [
    { tab: 'content', section: 'Content', name: 'text', type: 'text', label: 'Title' },
    { tab: 'content', section: 'Content', name: '__bind_text', type: 'data-binding', label: 'Dynamic content' },
    { tab: 'content', section: 'Content', name: 'link', type: 'url', label: 'Link' },
    style('Typography', 'typography', { type: 'typography' }), style('Emphasis', 'em-color'),
    style('Positioning', '__positioning', { type: 'positioning' }), style('Layout', '__resizing', { type: 'resizing' }),
    style('Layout', 'min-width', { label: 'Minimum width' }), style('Effects', 'opacity'), style('Effects', 'filter'),
    style('Flex item', 'flex-grow'), style('Grid item', 'grid-column'), style('Spacing', 'margin'),
];
const node = (styles = {}, settings = {}) => ({ type: 'heading', settings, styles: { desktop: { base: {} }, ...styles } });
const find = (sections, name) => sections.flatMap((section) => section.entries).find((entry) => entry.control.name === name);

test('sections read in Framer order, after the layer’s own content', async () => {
    const { layoutInspector } = await load();
    assert.deepEqual(layoutInspector(controls, { node: node() }).map((section) => section.name),
        ['Content', 'Position', 'Size', 'Layout', 'Text', 'Styles', 'Emphasis', 'Link', 'Dynamic data']);
});

test('no property is ever dropped, whether shown, behind "+" or only searchable', async () => {
    const { layoutInspector } = await load();
    const names = layoutInspector(controls, { node: node() }).flatMap((section) => section.entries.map((entry) => entry.control.name));
    assert.deepEqual(names.sort(), controls.map((control) => control.name).sort());
});

test('an unset property waits behind "+", and shows once set, on any screen size, or added', async () => {
    const { layoutInspector } = await load();
    assert.equal(find(layoutInspector(controls, { node: node() }), 'filter').shown, false);
    assert.equal(find(layoutInspector(controls, { node: node({ desktop: { base: { filter: 'blur(2px)' } } }) }), 'filter').shown, true);
    assert.equal(find(layoutInspector(controls, { node: node({ mobile: { base: { filter: 'blur(2px)' } } }) }), 'filter').shown, true);
    assert.equal(find(layoutInspector(controls, { node: node(), pinned: new Set(['filter']) }), 'filter').shown, true);
    assert.equal(find(layoutInspector(controls, { node: node() }), 'opacity').shown, true);
});

test('zero is a value; an empty object or the element’s own default is not', async () => {
    const { isSet } = await load();
    const margin = style('Spacing', 'margin'), index = style('Positioning', 'z-index');
    assert.equal(isSet(index, node({ desktop: { base: { 'z-index': 0 } } })), true);
    assert.equal(isSet(margin, node({ desktop: { base: { margin: { top: '', unit: 'px', linked: true } } } })), false);
    const fresh = node({ desktop: { base: { margin: { top: 8, unit: 'px' } } } });
    assert.equal(isSet(margin, fresh, fresh), false);
});

test('stack and grid item settings are offered only inside a stack or a grid', async () => {
    const { layoutInspector } = await load();
    const relevant = (parentDisplay) => { const sections = layoutInspector(controls, { node: node(), parentDisplay }); return [find(sections, 'flex-grow').relevant, find(sections, 'grid-column').relevant]; };
    assert.deepEqual(relevant('block'), [false, false]);
    assert.deepEqual(relevant('flex'), [true, false]);
    assert.deepEqual(relevant('grid'), [false, true]);
});

test('renamed properties are still found by their old names', async () => {
    const { layoutInspector } = await load();
    const entry = find(layoutInspector(controls, { node: node() }), 'min-width');
    assert.equal(entry.control.label, 'Min width');
    assert.match(entry.text, /minimum width/);
});
