const test = require('node:test');
const assert = require('node:assert/strict');
const load = () => import('../src/core/vectorPath.js');
const area = (paper, d) => { const s = new paper.PaperScope(); s.setup(new s.Size(1, 1)); return Math.abs(s.PathItem.create(d).area); };

test('path data of every kind reads into points and writes back the same shape', async () => {
    const { parsePath, pathData, boundsOf } = await load();
    assert.equal(pathData(parsePath('M0 0H100V50h-100z')), 'M0 0L100 0L100 50L0 50Z');
    assert.equal(pathData(parsePath('m10 10 20 0 0 20')), 'M10 10L30 10L30 30');
    assert.equal(pathData(parsePath('M0 0C0 10 10 20 20 20S40 10 40 0')), 'M0 0C0 10 10 20 20 20C30 20 40 10 40 0');
    assert.equal(parsePath('M0 0L10 0L10 10L0 0Z')[0].points.length, 3, 'a closing point is not doubled');
    const circle = parsePath('M0 50a50 50 0 01100 0a50 50 0 01-100 0z'); const box = boundsOf(circle);
    assert.equal(circle[0].points.length, 4); assert.ok(Math.abs(box.width - 100) < .1 && Math.abs(box.height - 100) < .1 && Math.abs(box.y) < .1);
    const quad = boundsOf(parsePath('M0 0Q50 100 100 0T200 0')); assert.ok(Math.abs(quad.height - 100) < .01, String(quad.height));
    assert.equal(pathData(parsePath('M1e1 0L2e1-5')), 'M10 0L20 -5'); assert.deepEqual(parsePath('nonsense'), []);
    assert.equal(parsePath('M0 0H10V10ZM2 2H4V4Z').length, 2);
});

test('adding a point keeps the line; bending puts it under the pointer', async () => {
    const { parsePath, segment, at, splitSegment, bendSegment, nearestOn } = await load();
    const [sub] = parsePath('M0 0C0 50 100 50 100 0'); const before = [.2, .5, .8].map((t) => at(segment(sub, 0), t));
    splitSegment(sub, 0, .4); assert.equal(sub.points.length, 3);
    before.forEach((p) => assert.ok(nearestOn([sub], p).distance < .05));
    const [line] = parsePath('M0 0L100 0'); bendSegment(line, 0, .5, { x: 0, y: 30 }); const middle = at(segment(line, 0), .5);
    assert.ok(Math.abs(middle.x - 50) < .01 && Math.abs(middle.y - 30) < .01);
});

test('corners, smooth points and rounded boxes', async () => {
    const { parsePath, makeSmooth, makeCorner, isSmooth, rectModel, boundsOf } = await load();
    const [sub] = parsePath('M0 0L50 50L100 0'); makeSmooth(sub, 1); assert.equal(isSmooth(sub.points[1]), true); makeCorner(sub, 1); assert.equal(isSmooth(sub.points[1]), false);
    assert.equal(rectModel(100, 50)[0].points.length, 4); assert.equal(rectModel(100, 50, [10, 10, 10, 10])[0].points.length, 8);
    const oval = rectModel(100, 100, [50, 50, 50, 50]); assert.equal(oval[0].points.length, 4); assert.ok(oval[0].points.every(isSmooth));
    const box = boundsOf(oval); assert.deepEqual([box.x, box.y, box.width, box.height].map(Math.round), [0, 0, 100, 100]);
});

test('shapes merge on their real curves', async () => {
    const paper = require('paper/dist/paper-core.js'); const { rectModel, mapModel, pathData } = await load();
    globalThis.self ??= globalThis; const { mergeModels } = await import('../src/core/vectorMerge.js');
    const a = rectModel(100, 100), b = mapModel(rectModel(100, 100), (p) => ({ x: p.x + 50, y: p.y })); const size = (op) => Math.round(area(paper, pathData(mergeModels([a, b], op))));
    assert.deepEqual(['unite', 'subtract', 'intersect'].map(size), [15000, 5000, 5000]);
    const hole = mergeModels([a, mapModel(rectModel(20, 20, [10, 10, 10, 10]), (p) => ({ x: p.x + 40, y: p.y + 40 }))], 'subtract'); assert.equal(hole.length, 2);
    assert.throws(() => mergeModels([a, b], 'explode'));
});

test('drawing settings are cleaned', async () => {
    const { normalizeDraw } = await import('../src/core/drawRuntime.js');
    assert.equal(normalizeDraw({}), null); assert.deepEqual(normalizeDraw({ drawLine: 'enter' }), { on: 'enter', time: 1400 }); assert.equal(normalizeDraw({ drawLine: 'load', drawTime: 5 }).time, 100);
});
