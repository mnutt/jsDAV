"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { promisify } = require("node:util");
const backend = require("../../lib/CardDAV/backends/mongo");

test("the same card URI can be read, updated and deleted independently in two books", async () => {
    const cards = [{ addressbookid: "a", uri: "one.vcf", carddata: "A" },
        { addressbookid: "b", uri: "one.vcf", carddata: "B" }];
    const index = query => cards.findIndex(card => Object.entries(query).every(([k, v]) => card[k] === v));
    const collection = {
        async findOne(query) { return cards[index(query)]; },
        async updateOne(query, update) { Object.assign(cards[index(query)], update.$set); },
        async deleteOne(query) { cards.splice(index(query), 1); }
    };
    const db = { collection: name => name === "cards" ? collection : { async updateOne() {} } };
    const store = backend.new(db);
    const call = (name, ...args) => promisify(store[name]).call(store, ...args);
    assert.equal((await call("getCard", "b", "one.vcf")).carddata, "B");
    await call("updateCard", "b", "one.vcf", "updated");
    assert.equal(cards[0].carddata, "A");
    await call("deleteCard", "b", "one.vcf");
    assert.deepEqual(cards.map(card => card.addressbookid), ["a"]);
});
