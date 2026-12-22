"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const source = fs.readFileSync(path.join(__dirname, "../src/core/convertForms.js"), "utf8").replace(/^export /gm, "");
const { formProblems } = new Function(`${source}; return { formProblems };`)();

test("publishing is held for forms visitors would not see", () => {
    const form = (id, formId) => ({ id, type: "convert-form", settings: { form_id: formId } });
    const nodes = [{ id: "s", type: "section", children: [form("a", ""), form("b", "live"), form("c", "draft"), form("d", "deleted")] }];
    const forms = [{ id: "live", status: "published" }, { id: "draft", status: "draft", name: "Waitlist" }];
    assert.deepEqual(formProblems(nodes, { status: "ready", forms }).map(({ node, reason }) => [node, reason]), [["a", "missing"], ["c", "draft"], ["d", "gone"]]);
    // Without Convert's list only an unchosen form is certain.
    assert.deepEqual(formProblems(nodes, { status: "error", forms: [] }).map(({ node }) => node), ["a"]);
});
