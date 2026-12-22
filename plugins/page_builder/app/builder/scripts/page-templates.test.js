import assert from 'node:assert/strict';
import test from 'node:test';
import { BASE_CSS } from '../src/core/designTokens.js';
import { TEMPLATES } from '../templates/index.mjs';

const walk = (nodes, visit) => nodes.forEach((node) => { visit(node); walk(node.children || [], visit); });

test('templates stay within what one page tool call accepts, and hold no form of ours', () => {
    TEMPLATES.forEach((template) => {
        [true, false].forEach((form) => {
            let count = 0;
            walk(template.children({ form }), (node) => {
                count += 1;
                if (node.type === 'convert-form') { assert.ok(form); assert.equal(node.settings.form_id, ''); }
            });
            assert.ok(count > 0 && count <= 240, `${template.key}: ${count}`);
        });
    });
});

test('links inside a template lead somewhere on it', () => {
    TEMPLATES.forEach((template) => {
        const ids = new Set(); const links = new Set();
        walk(template.children({ form: true }), ({ settings }) => {
            if (settings.cssId) ids.add(`#${settings.cssId}`);
            if (/^#./.test(settings.url || '') && settings.url !== '#next') links.add(settings.url);
        });
        links.forEach((link) => assert.ok(ids.has(link), `${template.key}: ${link}`));
    });
});

test('text takes the colour of the section around it', () => {
    assert.match(BASE_CSS, /\.ink-canvas-root\{color:var\(--ink-t-text\)/);
    assert.doesNotMatch(BASE_CSS, /ink-el-(heading|paragraph)\)\{margin:0;color:var/);
});
