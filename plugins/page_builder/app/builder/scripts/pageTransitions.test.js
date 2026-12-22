const test = require('node:test');
const assert = require('node:assert/strict');

test('page transitions read leniently and compile to cross-document view transitions', async () => {
    const { normalizePageTransition, pageTransitionCss, sharedTransitionName } = await import('../src/core/pageTransitions.js');
    assert.deepEqual(normalizePageTransition('rise'), { effect: 'rise', duration: 450 });
    assert.deepEqual(normalizePageTransition({ effect: 'spin', duration: 99999 }), { effect: 'none', duration: 1500 });
    assert.equal(normalizePageTransition({ effect: 'fade', duration: 20 }).duration, 150);
    assert.equal(pageTransitionCss({}), '');
    assert.equal(pageTransitionCss({ pageTransition: { effect: 'none' } }), '');
    const css = pageTransitionCss({ pageTransition: { effect: 'slide', duration: 600 } });
    assert.match(css, /@view-transition\{navigation:auto\}/);
    assert.match(css, /::view-transition-new\(root\)\{animation:ink-page-arrive 600ms/);
    assert.match(css, /prefers-reduced-motion:reduce/);
    assert.match(pageTransitionCss({ pageTransition: 'wipe' }), /::view-transition-old\(root\)\{animation:none\}/);
    assert.equal(sharedTransitionName('Case Photo!'), 'case-photo');
    assert.equal(sharedTransitionName('3d card'), 'x-3d-card');
    assert.equal(sharedTransitionName('root'), '');
    assert.equal(sharedTransitionName(''), '');
});
