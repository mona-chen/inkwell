const assert = require('node:assert/strict'); const fs = require('node:fs'); const path = require('node:path'); const test = require('node:test');
const load = () => import(`data:text/javascript;base64,${fs.readFileSync(path.join(__dirname, '../src/core/cssValues.js')).toString('base64')}`);

test('CSS spacing reads as the values the panel edits', async () => {
    const { structuredValue } = await load();
    assert.deepEqual(structuredValue('padding', '0px 28px 0px 28px'), { top: 0, right: 28, bottom: 0, left: 28, unit: 'px', linked: false });
    assert.deepEqual(structuredValue('padding', '2rem 0'), { top: 2, right: 0, bottom: 2, left: 0, unit: 'rem', linked: false });
    assert.deepEqual(structuredValue('border-radius', '12px'), { top: 12, right: 12, bottom: 12, left: 12, unit: 'px', linked: true });
    assert.deepEqual(structuredValue('gap', '36px'), { row: 36, column: 36, unit: 'px', linked: true });
});

test('what cannot be translated exactly is left alone', async () => {
    const { structuredValue } = await load();
    ['0 auto', '10px 5%', 'calc(1rem + 2px)', 'var(--space)', ''].forEach((value) => assert.equal(structuredValue('margin', value), value));
    assert.equal(structuredValue('width', '40px'), '40px'); const object = { top: 1 }; assert.equal(structuredValue('padding', object), object);
});

test('a centred margin keeps its auto sides', async () => {
    const { sidesWithAuto } = await load();
    assert.deepEqual(sidesWithAuto('0px auto 12px'), { top: 0, right: 'auto', bottom: 12, left: 'auto', unit: 'px', linked: false });
    assert.equal(sidesWithAuto('10px 5px'), null); assert.equal(sidesWithAuto('calc(1px) auto'), null);
});
