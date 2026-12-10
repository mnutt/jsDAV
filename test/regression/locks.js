"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { promisify } = require("node:util");
const backend = require("../../lib/DAV/plugins/locks/fs");

test("two lock stores sharing a directory preserve concurrent shared locks", async t => {
    const dir = await fs.mkdtemp(path.join(tmpdir(), "jsdav-lock-test-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    const a = backend.new(dir), b = backend.new(dir);
    const acquire = (store, token) => promisify(store.lock).call(store, "folder",
        { token, scope: 1, depth: 1 });
    await Promise.all([acquire(a, "first"), acquire(b, "second")]);
    const read = () => promisify(a.getLocks).call(a, "folder/child", false);
    assert.deepEqual((await read()).map(lock => lock.token).sort(), ["first", "second"]);
    await promisify(b.unlock).call(b, "folder", { token: "second" });
    assert.deepEqual((await read()).map(lock => lock.token), ["first"]);
});
