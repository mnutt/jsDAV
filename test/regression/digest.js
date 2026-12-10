"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const Digest = require("../../lib/DAV/plugins/auth/abstractDigest");

test("Digest contexts share challenges but retain their own authenticated identity", async () => {
    const md5 = value => createHash("md5").update(value).digest("hex");
    const backend = Digest.extend({
        getDigestHash(realm, user, callback) {
            setImmediate(() => callback(null, md5([user, realm, "password"].join(":"))));
        }
    }).new();
    async function login(user) {
        const session = backend.forRequest();
        const handler = { httpRequest: { headers: {}, method: "GET", url: "/file" } };
        let challenge;
        const authenticate = () => new Promise(resolve =>
            session.authenticate(handler, "DAV", (err, ok) => {
                if (err) challenge = err.headers["WWW-Authenticate"];
                resolve(ok);
            }));
        assert.equal(await authenticate(), false);
        const nonce = challenge.match(/nonce="([^"]+)"/)[1];
        const response = md5([md5(user + ":DAV:password"), nonce, "00000001", "client", "auth",
            md5("GET:/file")].join(":"));
        handler.httpRequest.headers.authorization = 'Digest ' + Object.entries({
            username: user, realm: "DAV", nonce, nc: "00000001", cnonce: "client", qop: "auth",
            uri: "/file", response
        }).map(([key, value]) => key + '="' + value + '"').join(", ");
        assert.equal(await authenticate(), true);
        const authenticatedUser = session.currentUser;
        assert.equal(await authenticate(), false);
        assert.equal(session.currentUser, null);
        return authenticatedUser;
    }
    assert.deepEqual(await Promise.all([login("alice"), login("bob")]), ["alice", "bob"]);
});
