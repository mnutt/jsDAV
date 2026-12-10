"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { Readable } = require("node:stream");
const { promisify } = require("node:util");
const path = require("node:path");
const { tmpdir } = require("node:os");
const write = require("../../lib/DAV/backends/fs/write");

test("a failed replacement preserves the file and removes staged data", async t => {
    const dir = await fs.mkdtemp(path.join(tmpdir(), "jsdav-write-test-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    const target = path.join(dir, "document");
    await fs.writeFile(target, "original");
    async function* interrupted() {
        yield Buffer.from("partial");
        throw new Error("upload interrupted");
    }
    await assert.rejects(promisify(write.stream)(dir, target, Readable.from(interrupted())), /interrupted/);
    assert.equal(await fs.readFile(target, "utf8"), "original");
    assert.deepEqual(await fs.readdir(dir), ["document"]);
});
