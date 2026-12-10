"use strict";

// DAVROS_ROOT must point to a Davros checkout with this jsDAV linked as its dependency.
// Run with Davros's Node version: node --test --test-force-exit test/compat/davros-move.js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { createRequire } = require("node:module");
const { createHash, randomUUID } = require("node:crypto");

test("Davros can retry a failed Nextcloud MOVE without losing the old file", {
    skip: !process.env.DAVROS_ROOT && "Set DAVROS_ROOT to a candidate-linked checkout"
}, async t => {
    const appRequire = createRequire(path.resolve(process.env.DAVROS_ROOT, "package.json"));
    assert.equal(fs.realpathSync(appRequire.resolve("jsDAV/lib/jsdav")),
        fs.realpathSync(require.resolve("../../lib/jsdav")));
    const request = appRequire("supertest");
    const support = appRequire("./server/tests/support");
    const server = support.makeApp();
    const root = process.env.STORAGE_PATH;
    const session = randomUUID();
    const folder = "/uploads/" + session;
    t.after(async () => {
        await support.closeServer(server);
        await fs.promises.rm(path.join(os.tmpdir(), "uploads", session), { recursive: true, force: true });
        await fs.promises.rm(root, { recursive: true, force: true });
    });
    const body = Buffer.from("replacement");
    const checksum = "SHA1:" + createHash("sha1").update(body).digest("hex");
    const destination = path.join(root, "existing.txt");
    const move = () => request(server).move(folder + "/.file")
        .set("Destination", "/dav/existing.txt").set("OC-Checksum", checksum);
    await request(server).put("/dav/existing.txt").set("Content-Type", "application/octet-stream")
        .send(Buffer.from("original")).expect(201);
    await request(server).mkcol(folder).expect(201);
    await request(server).put(folder + "/00001").set("OC-Chunk-Offset", "0")
        .set("Content-Type", "application/octet-stream").send(body).expect(201);
    const rename = fs.rename;
    const stub = t.mock.method(fs, "rename", (from, to, callback) => {
        if (to === destination) return callback(new Error("Simulated rename failure"));
        return rename(from, to, callback);
    });
    await move().expect(500);
    assert.equal(await fs.promises.readFile(destination, "utf8"), "original");
    stub.mock.restore();
    await move().expect(204);
    assert.deepEqual(await fs.promises.readFile(destination), body);
});
