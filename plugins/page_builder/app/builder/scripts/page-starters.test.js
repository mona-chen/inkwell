"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { composePage } = require("./section-archetypes");

const source = fs.readFileSync(path.join(__dirname, "../src/core/pageStarters.js"), "utf8").replace(/^export /gm, "");
const { PAGE_STARTERS, composeStarter } = new Function(`${source}; return { PAGE_STARTERS, composeStarter };`)();
const walk = (specs) => specs.flatMap((spec) => [spec, ...walk(spec.children || [])]);

test("every starter composes, and every in-page link has somewhere to go", () => {
    Object.keys(PAGE_STARTERS).forEach((name) => {
        const nodes = walk(composeStarter(name, { composePage }));
        const ids = new Set(nodes.map((node) => node.settings?.cssId).filter(Boolean));
        assert.ok(nodes.length > 10, name);
        nodes.map((node) => node.settings?.url).filter((url) => /^#./.test(url || "")).forEach((url) => {
            assert.ok(ids.has(url.slice(1)), `${name}: ${url} has no target`);
        });
    });
});

test("a Convert form appears only where Convert can receive it", () => {
    const forms = (options) => walk(composeStarter("lead", { composePage, ...options })).filter((node) => node.type === "convert-form").length;
    assert.equal(forms({ convertForm: true }), 1);
    assert.equal(forms({}), 0);
    assert.equal(composeStarter("nope", { composePage }), null);
});

test("the Ruby list and the designs name the same starters", () => {
    const ruby = fs.readFileSync(path.join(__dirname, "../../../../../app/services/page_starters.rb"), "utf8");
    const keys = [...ruby.matchAll(/key: "(\w+)"/g)].map((match) => match[1]).filter((key) => key !== "blank");
    assert.deepEqual([...keys, "lead"].sort(), Object.keys(PAGE_STARTERS).sort());
});
