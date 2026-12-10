"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { promisify } = require("node:util");
const Directory = require("../../lib/DAV/backends/fs/directory");

test("a backend with its own writeFileChunk still inherits X-File-Size uploads", async t => {
    const root = await fs.mkdtemp(path.join(tmpdir(), "jsdav-chunk-dispatch-"));
    t.after(() => fs.rm(root, { force: true, recursive: true }));
    const directory = Directory.extend({
        writeFileChunk() { assert.fail("Dispatched to the custom chunk protocol"); }
    }).new(root, root);
    const handler = {
        httpRequest: { headers: { "x-file-size": "4" } },
        server: { chunkedUploads: {} },
        getRequestBody(enc, stream, force, done) {
            stream.once("close", done);
            stream.end("data");
        }
    };
    await promisify(directory.createFileStream).call(directory, handler, "target", "binary");
    assert.equal(await fs.readFile(path.join(root, "target"), "utf8"), "data");
});
