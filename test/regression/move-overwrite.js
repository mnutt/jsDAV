"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { tmpdir } = require("node:os");
const { once } = require("node:events");
const jsdav = require("../../lib/jsdav");
const Tree = require("../../lib/DAV/backends/fs/tree");

test("file MOVE preserves both resources on failure and honors Overwrite", async t => {
    const root = await fs.mkdtemp(path.join(tmpdir(), "jsdav-move-"));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    let failedMove = true;
    const tree = Tree.extend({
        move(source, destination, done) {
            if (failedMove) return done(new Error("Simulated rename failure"));
            Tree.move.call(this, source, destination, done);
        }
    }).new(root);
    const server = jsdav.mount({ tree, plugins: {} });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => { server.closeAllConnections(); server.close(); });
    await fs.writeFile(path.join(root, "target"), "original");
    await fs.writeFile(path.join(root, "source"), "replacement");
    const uri = "http://127.0.0.1:" + server.address().port;
    const move = overwrite => fetch(uri + "/source", { method: "MOVE",
        headers: { Destination: uri + "/target", Overwrite: overwrite } });
    assert.equal((await move("F")).status, 412);
    assert.equal((await move("T")).status, 500);
    assert.equal(await fs.readFile(path.join(root, "target"), "utf8"), "original");
    assert.equal(await fs.readFile(path.join(root, "source"), "utf8"), "replacement");
    failedMove = false;
    assert.equal((await move("T")).status, 204);
    assert.equal(await fs.readFile(path.join(root, "target"), "utf8"), "replacement");
});
