"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { tmpdir } = require("node:os");
const { promisify } = require("node:util");
const Tree = require("../../lib/DAV/backends/fs/tree");

test("directory listings, file lookup and copy agree on ordinary filesystem nodes", async t => {
    const root = await fs.mkdtemp(path.join(tmpdir(), "jsdav-tree-test-"));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    await fs.writeFile(path.join(root, "document"), "contents");
    await fs.symlink("document", path.join(root, "alias"));
    const tree = Tree.new(root);
    const directory = await promisify(tree.getNodeForPath).call(tree, "");
    assert.deepEqual((await promisify(directory.getChildren).call(directory)).map(n => n.getName()), ["document"]);
    await assert.rejects(promisify(tree.getNodeForPath).call(tree, "alias"), err => err.code === 403);
    await promisify(tree.copy).call(tree, "document", "copy");
    assert.equal(await fs.readFile(path.join(root, "copy"), "utf8"), "contents");
});
