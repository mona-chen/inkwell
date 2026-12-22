const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const load = async (file) => {
  const source = fs.readFileSync(path.join(__dirname, '../src/core', file), 'utf8');
  return import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
};

// Just enough of the DOM for the emphasis helpers: elements, text nodes and child lists.
function fakeDocument() {
  const doc = {
    createTextNode: (text) => ({ nodeType: 3, textContent: text }),
    createElement: (tag) => {
      const el = { nodeType: 1, tagName: tag.toUpperCase(), className: '', dataset: {}, childNodes: [], ownerDocument: doc,
        appendChild(child) { this.childNodes.push(child); return child; },
        matches(selector) { return selector.split(',').map((s) => s.trim()).some((s) => s === tag || (s === '.ink-em' && this.className === 'ink-em')); },
        get textContent() { return this.childNodes.map((c) => c.textContent).join(''); },
        set textContent(value) { this.childNodes = [doc.createTextNode(value)]; } };
      return el;
    },
  };
  return doc;
}

test('asterisks become emphasis elements built from text, never parsed as HTML', async () => {
  const { appendEmphasis } = await load('emphasis.js');
  const doc = fakeDocument();
  const h = appendEmphasis(doc.createElement('h1'), 'Build the company *you meant to build.*');
  assert.equal(h.childNodes.length, 2);
  assert.equal(h.childNodes[0].textContent, 'Build the company ');
  assert.equal(h.childNodes[1].className, 'ink-em');
  assert.equal(h.childNodes[1].textContent, 'you meant to build.');
  const unsafe = appendEmphasis(doc.createElement('p'), '<img src=x onerror=alert(1)> *ok*');
  assert.equal(unsafe.childNodes[0].nodeType, 3);
  assert.equal(unsafe.childNodes[0].textContent, '<img src=x onerror=alert(1)> ');
});

test('a lone asterisk and an empty pair stay as written', async () => {
  const { appendEmphasis } = await load('emphasis.js');
  const doc = fakeDocument();
  assert.equal(appendEmphasis(doc.createElement('p'), 'Plans from £5*').textContent, 'Plans from £5*');
  assert.equal(appendEmphasis(doc.createElement('p'), 'a ** b').childNodes.length, 1);
});

test('inline editing reads emphasis back as asterisks, including a typed italic', async () => {
  const { appendEmphasis, readEmphasis } = await load('emphasis.js');
  const doc = fakeDocument();
  const source = 'Fewer priorities. *Clearer decisions.*';
  assert.equal(readEmphasis(appendEmphasis(doc.createElement('h2'), source)), source);
  const typed = doc.createElement('h2');
  typed.appendChild(doc.createTextNode('Plain and '));
  const i = doc.createElement('i'); i.textContent = 'slanted'; typed.appendChild(i);
  assert.equal(readEmphasis(typed), 'Plain and *slanted*');
});

test('serif display faces load their real italic, upright pairs first', async () => {
  const { fontImportUrl, GOOGLE_FONTS } = await load('fonts.js');
  assert.ok(GOOGLE_FONTS.some((f) => f.value === 'Instrument Serif'));
  assert.equal(fontImportUrl('Instrument Serif'), 'https://fonts.googleapis.com/css2?family=Instrument+Serif:ital,wght@0,400;1,400&display=swap');
  assert.match(fontImportUrl('Lora'), /ital,wght@0,400;0,500;0,600;0,700;1,400;1,500;1,600;1,700&/);
  assert.match(fontImportUrl('Inter'), /family=Inter:wght@400;500;600;700;800&/);
});

test('fonts named only in an emphasis style are still loaded', async () => {
  const { usedFonts } = await load('fonts.js');
  const doc = { data: { settings: {}, children: [{ styles: { desktop: { base: { 'em-font-family': 'Instrument Serif, serif', 'font-family': 'Instrument Sans' } } }, children: [] }] } };
  assert.deepEqual(usedFonts(doc).sort(), ['Instrument Sans', 'Instrument Serif']);
});
