const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const load = async () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/core/textRevealRuntime.js'), 'utf8');
  return import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
};

test('a text reveal is off unless a known mode is chosen, with sensible per-mode timing', async () => {
  const { normalizeTextReveal, TEXT_REVEAL_RUNTIME } = await load();
  assert.equal(normalizeTextReveal({}), null);
  assert.equal(normalizeTextReveal({ textReveal: 'sideways' }), null);
  assert.deepEqual(normalizeTextReveal({ textReveal: 'words' }), { by: 'words', trigger: 'enter', stagger: 45, delay: 0 });
  assert.deepEqual(normalizeTextReveal({ textReveal: 'lines', textRevealTrigger: 'load', textRevealDelay: 200 }), { by: 'lines', trigger: 'load', stagger: 110, delay: 200 });
  assert.equal(normalizeTextReveal({ textReveal: 'letters', textRevealStagger: 9999 }).stagger, 400);
  // The runtime ships inside saved page HTML that is later rendered as a template.
  assert.doesNotMatch(TEXT_REVEAL_RUNTIME, /\{\{|\}\}|<%|%>/);
});
