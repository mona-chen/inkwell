import test from 'node:test'; import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises';
const { optionLabel } = await import(`data:text/javascript;base64,${Buffer.from(await readFile(new URL('../src/core/optionLabels.js', import.meta.url))).toString('base64')}`);
test('choices read as words, tags and numbers stay as they are', () => {
    assert.equal(optionLabel('flex-start'), 'Start'); assert.equal(optionLabel('is-narrow'), 'Narrow'); assert.equal(optionLabel('space-between'), 'Space between'); assert.equal(optionLabel('info'), 'Info');
    assert.equal(optionLabel('span'), 'span'); assert.equal(optionLabel('h2'), 'h2'); assert.equal(optionLabel('16 / 9'), '16 / 9'); assert.equal(optionLabel(400), '400'); assert.equal(optionLabel({ label: 'Same window', value: '_self' }), 'Same window');
});
