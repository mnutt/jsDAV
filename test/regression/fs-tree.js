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

test("custom file types, directory types and listing filters propagate through nested lookups", async t => {
    const ExtTree = require("../../lib/DAV/backends/fsext/tree");
    const root = await fs.mkdtemp(path.join(tmpdir(), "jsdav-custom-tree-"));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    const folder = path.join(root, "folder");
    await fs.mkdir(folder);
    for (const name of ["visible", ".gitkeep", ".jsdav", ".jsdav-upload-private"]) {
        await fs.writeFile(path.join(folder, name), name);
    }
    await fs.symlink("visible", path.join(folder, "alias"));
    const tree = ExtTree.extend({
        fileType: ExtTree.fileType.extend({ kind: "custom-file" }),
        directoryType: ExtTree.directoryType.extend({ kind: "custom-directory" }),
        listEntry(name) { return ExtTree.listEntry(name) && name !== ".gitkeep"; }
    }).new(root);
    const lookup = promisify(tree.getNodeForPath).bind(tree);
    const directory = await lookup("folder");
    assert.equal(directory.kind, "custom-directory");
    const child = promisify(directory.getChild).bind(directory);
    const nodes = await promisify(directory.getChildren).call(directory);
    assert.deepEqual(nodes.map(node => node.getName()), ["visible"]);
    for (const node of [nodes[0], await child("visible"), await lookup("folder/visible")]) {
        assert.equal(node.kind, "custom-file");
        assert.equal(node.root, root);
    }
    for (const name of [".jsdav-upload-private", "alias"]) {
        await assert.rejects(child(name), err => err.code === 403);
        await assert.rejects(lookup("folder/" + name), err => err.code === 403);
    }
});
