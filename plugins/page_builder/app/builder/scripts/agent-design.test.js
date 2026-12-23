const test = require('node:test');
const assert = require('node:assert/strict');

const tokens = { background: '#F4F1E8', surface: '#FFFFFF', text: '#0C1912', muted: '#5B6A5F', accent: '#2C6B33', accentContrast: '#F7F4EC', border: '#DCD7C7' };
const layer = (base, settings = {}) => ({ settings, styles: { desktop: { base } } });

test('text inside a dark band becomes readable, and light again inside a light card', async () => {
    const { contrast, parseColour, surfaceCss, surfaceOf } = await import('../src/core/surfaceContext.js');
    const page = parseColour(tokens.background);
    const band = layer({ background: '#0B1512' }), dark = surfaceOf(band, tokens, page);
    const inkOf = (css) => parseColour(css.match(/--ink-on-text:([^;]+)/)[1]);
    assert.ok(contrast(inkOf(surfaceCss('.x', band, dark, tokens)), dark) > 7);
    const card = layer({ background: '#ffffff' }), light = surfaceOf(card, tokens, dark);
    assert.ok(contrast(inkOf(surfaceCss('.y', card, light, tokens)), light) > 7);
    assert.equal(surfaceOf(layer({}), tokens, page), null);
    assert.ok(contrast(surfaceOf(layer({}, { shaderFill: { enabled: true, colorA: '#07110D', colorB: '#1E3C24' } }), tokens, page), { r: 255, g: 255, b: 255 }) > 7);
});

test('a style value sent as a setting still reaches the page', async () => {
    const { liftStyleSettings } = await import('../src/core/styleSettings.js');
    const heading = { defaults: { settings: { text: '' } }, controls: [{ name: 'text' }, { name: 'em-font-family', target: 'styles' }, { name: 'color', target: 'styles' }] };
    const out = liftStyleSettings(heading, { text: 'Hi', 'em-font-family': 'Instrument Serif, serif', color: 'red' }, { desktop: { base: { color: 'blue' } } });
    assert.deepEqual(out.settings, { text: 'Hi' });
    assert.deepEqual(out.styles.desktop.base, { color: 'blue', 'em-font-family': 'Instrument Serif, serif' });
    assert.deepEqual(liftStyleSettings(heading, { text: 'Hi' }, {}).lifted, []);
});

test('rows of numbers and cards use as many columns as they have items', async () => {
    const { buildSection } = await import('../src/core/sectionArchetypes.js');
    const gridOf = (count) => buildSection('stats', { content: { stats: Array.from({ length: count }, (_, i) => ({ number: i, title: 'x' })) } }).spec.children[0].children[0];
    assert.equal(gridOf(3).settings.cssClasses, 'ink-arch-grid');
    assert.match(gridOf(4).settings.cssClasses, /--4/);
    assert.match(gridOf(2).settings.cssClasses, /--2/);
});

test('ready-made sections after a hand-built hero are reported, but questions and a footer are fine', async () => {
    const { stockAfterCustom } = await import('../src/core/renderedAudit.js');
    const root = (id, type, cssClasses = '', children = []) => ({ id, type, settings: { cssClasses }, children });
    const hero = root('h', 'frame', '', [root('t', 'heading')]);
    const stock = (id, name) => root(id, 'section', `ink-arch-section ink-arch-${name}`);
    assert.deepEqual(stockAfterCustom([hero, ...hero.children, stock('a', 'features'), stock('b', 'faq'), stock('c', 'footer')]), []);
    const [issue] = stockAfterCustom([hero, ...hero.children, stock('a', 'features'), stock('d', 'gallery'), stock('b', 'faq')]);
    assert.equal(issue.code, 'stock-sections'); assert.deepEqual(issue.elements.map((e) => e.id), ['a', 'd']);
    assert.deepEqual(stockAfterCustom([stock('a', 'hero'), stock('d', 'gallery'), stock('e', 'cta')]), []);
});
