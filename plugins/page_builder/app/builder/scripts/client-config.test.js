"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const load = () => import("../src/core/clientConfig.js");

const withWindow = async (value, callback) => {
    const previous = globalThis.window;
    try {
        if (value === undefined) delete globalThis.window;
        else globalThis.window = value;
        await callback();
    } finally {
        if (previous === undefined) delete globalThis.window;
        else globalThis.window = previous;
    }
};

test("hidden archetypes and elements come from window.inkBuilderClientConfig", async () => {
    const { hiddenArchetypeNames, hiddenElementTypes, isArchetypeHidden, isElementHidden } = await load();
    await withWindow({
        inkBuilderClientConfig: {
            hiddenArchetypes: ["blogList", " BlogPost ", 7, ""],
            hiddenElements: ["query-loop", "post-content"],
        },
    }, () => {
        assert.deepEqual([...hiddenArchetypeNames()], ["bloglist", "blogpost"]);
        assert.deepEqual([...hiddenElementTypes()], ["query-loop", "post-content"]);
        assert.equal(isArchetypeHidden("blogList"), true);
        assert.equal(isArchetypeHidden("hero"), false);
        assert.equal(isElementHidden("query-loop"), true);
        assert.equal(isElementHidden("heading"), false);
    });
});

test("missing or malformed client config hides nothing", async () => {
    const { isArchetypeHidden, isElementHidden } = await load();
    await withWindow(undefined, () => {
        assert.equal(isArchetypeHidden("blogList"), false);
        assert.equal(isElementHidden("query-loop"), false);
    });
    for (const value of [null, "config", [], { hiddenArchetypes: "blogList", hiddenElements: { "query-loop": true } }]) {
        await withWindow({ inkBuilderClientConfig: value }, () => {
            assert.equal(isArchetypeHidden("blogList"), false);
            assert.equal(isElementHidden("query-loop"), false);
        });
    }
});
