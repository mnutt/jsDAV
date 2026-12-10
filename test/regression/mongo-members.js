"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { promisify } = require("node:util");
const backend = require("../../lib/DAVACL/backends/mongo");

test("group membership returns URI strings in both directions", async () => {
    const membership = { principalId: "groups/staff", memberId: "principals/alice" };
    const db = { collection: () => ({
        async findOne({ uri }) { return { uri }; },
        find(query) {
            const matches = Object.entries(query).every(([key, value]) => membership[key] === value);
            return { async toArray() { return matches ? [membership] : []; } };
        }
    }) };
    const store = backend.new(db);
    assert.deepEqual(await promisify(store.getGroupMemberSet).call(store, "groups/staff"), ["principals/alice"]);
    assert.deepEqual(await promisify(store.getGroupMemberShip).call(store, "principals/alice"), ["groups/staff"]);
});
