const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const stage = { width: 1000, height: 800 };
const camera = { x: 50, y: 64, scale: 0.5 };

test('revealing a layer moves the camera only as far as needed', async () => {
    const { revealCamera } = await import('../src/core/ViewportManager.js');
    assert.deepEqual(revealCamera(camera, { left: 0, top: 40, width: 1440, height: 400 }, stage), { x: 50, y: 64 }, 'already in view');
    const far = revealCamera(camera, { left: 0, top: 4000, width: 1440, height: 400 }, stage);
    assert.equal(far.x, 50);
    const top = far.y + 4000 * 0.5;
    assert.ok(top >= 72 && top + 200 <= 800 - 84, `layer sits between the bars, at ${top}`);
    const tall = revealCamera(camera, { left: 0, top: 4000, width: 1440, height: 3000 }, stage);
    assert.equal(tall.y + 4000 * 0.5, 72, 'a tall layer shows its top');
    const inside = { ...camera, y: 64 - 2300 };
    assert.equal(revealCamera(inside, { left: 0, top: 4000, width: 1440, height: 3000 }, stage).y, inside.y, 'a tall layer already filling the stage stays put');
});

test('nothing scrolls the workspace itself', () => {
    const read = (file) => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
    assert.match(read('styles/editor/_studio.scss'), /\.ink-canvas-stage \{ position: relative; overflow: clip;/);
    ['core/BuilderV2.js', 'core/FinderManager.js'].forEach((file) => assert.doesNotMatch(read(file), /scrollIntoView/, file));
});
