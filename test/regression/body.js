"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Readable, Writable } = require("node:stream");
const { promisify } = require("node:util");
const read = promisify(require("../../lib/shared/body").read);

test("buffered bodies obey the configured limit, while streaming accepts larger files", async () => {
    const value = Buffer.from("ordinary body");
    await assert.rejects(read(Readable.from([value]), 4, null), err => err.code === 413);
    const chunks = [];
    const output = new Writable({ write(chunk, encoding, done) { chunks.push(chunk); done(); } });
    await read(Readable.from([value]), 4, output);
    assert.deepEqual(Buffer.concat(chunks), value);
});
