/*
 * @package jsDAV
 * @subpackage DAV
 * @copyright Copyright(c) 2011 Ajax.org B.V. <info AT ajax DOT org>
 * @author Mike de Boer <info AT mikedeboer DOT nl>
 * @license http://github.com/mikedeboer/jsDAV/blob/master/LICENSE MIT License
 */
"use strict";

var Base = require("./../../../shared/base");
var jsDAV_Server = require("./../../server");

var Fs = require("fs");
var Path = require("node:path");
var { randomUUID } = require("node:crypto");
var { setTimeout: delay } = require("node:timers/promises");
var Exc = require("../../../shared/exceptions");

async function readLocks(path) {
    let data;
    try {
        data = await Fs.promises.readFile(path, "utf8");
    } catch (err) {
        if (err.code === "ENOENT") return [];
        throw err;
    }
    const locks = JSON.parse(data);
    if (!Array.isArray(locks) || locks.some(lock => !lock || typeof lock.token !== "string" ||
        !Number.isFinite(lock.timeout) || !Number.isFinite(lock.created)))
        throw new Error("Invalid stored DAV locks");
    return locks.filter(lock => lock.timeout === -1 || lock.created + lock.timeout * 1000 > Date.now());
}

function covers(lock, uri) {
    return lock.uri === uri || (lock.depth !== 0 && uri.startsWith(lock.uri ? lock.uri + "/" : ""));
}

// Coordinate writers across backend instances and processes sharing this directory.
async function transaction(backend, operation) {
    const guard = Path.join(backend.dataDir, ".jsdav-lock-update");
    await Fs.promises.mkdir(backend.dataDir, { recursive: true });
    const deadline = Date.now() + 5000;
    for (;;) {
        try {
            await Fs.promises.mkdir(guard);
            break;
        } catch (err) {
            if (err.code !== "EEXIST" || Date.now() >= deadline) throw err;
            await delay(20);
        }
    }
    try { return await operation(); }
    finally { await Fs.promises.rmdir(guard); }
}

async function save(path, records) {
    const temp = path + "." + randomUUID();
    try {
        await Fs.promises.writeFile(temp, JSON.stringify(records), { flag: "wx", mode: 0o600 });
        await Fs.promises.rename(temp, path);
    } finally { await Fs.promises.rm(temp, { force: true }); }
}
var Util = require("./../../../shared/util");

/**
 * The Lock manager allows you to handle all file-locks centrally.
 *
 * This Lock Manager stores all its data in the filesystem. By default it will do
 * this in the system"s standard temporary (session) directory,
 * but this can be overriden by specifiying an alternative path in the contructor
 */
var jsDAV_Locks_Backend_FS = module.exports = Base.extend({
    initialize: function(dataDir) {
        this.dataDir = dataDir || jsDAV_Server.DEFAULT_TMPDIR + "/jsdav";

    },

    getFilenameForUri: function(uri) {
        return this.dataDir + "/jsdav_" + Util.createHash(uri, "sha1") + ".locks";
    },

    /**
     * Returns a list of jsDAV_Locks_LockInfo objects
     *
     * This method should return all the locks for a particular uri, including
     * locks that might be set on a parent uri.
     *
     * @param {String} uri
     * @return array
     */
    getLocks: function(uri, returnChildLocks, cbgetlocks) {
        this.listLocks(uri, returnChildLocks).then(locks => cbgetlocks(null, locks), cbgetlocks);
    },

    listLocks: async function(uri, children) {
        const paths = new Map();
        const parts = uri.split("/");
        for (let i = 0; i <= parts.length; i++) {
            const ancestor = parts.slice(0, i).join("/");
            paths.set(this.getFilenameForUri(ancestor), ancestor);
        }
        if (children) {
            let files;
            try { files = await Fs.promises.readdir(this.dataDir); }
            catch (err) { if (err.code !== "ENOENT") throw err; files = []; }
            for (const file of files.filter(name => /^jsdav_[a-f0-9]{40}\.locks$/.test(name))) {
                const path = Path.join(this.dataDir, file);
                if (!paths.has(path)) paths.set(path, undefined);
            }
        }
        const result = [];
        for (const [path, ancestor] of paths) {
            for (const lock of await readLocks(path)) {
                lock.uri ??= ancestor;
                if (typeof lock.uri !== "string" || this.getFilenameForUri(lock.uri) !== path) continue;
                if (covers(lock, uri) || (children && covers({ uri, depth: 1 }, lock.uri)))
                    result.push(lock);
            }
        }
        return result;
    },

    lock: function(uri, lock, callback) {
        transaction(this, async () => {
            const locks = await this.listLocks(uri, lock.depth !== 0);
            const conflict = locks.find(other => other.token !== lock.token &&
                (other.scope === 2 || lock.scope === 2));
            if (conflict) throw new Exc.Locked(conflict);
            lock.timeout = 1800;
            lock.created = Date.now();
            const records = locks.filter(other => other.uri === uri && other.token !== lock.token);
            records.push({ token: lock.token, owner: lock.owner, scope: lock.scope,
                depth: lock.depth, timeout: lock.timeout, created: lock.created, uri });
            await save(this.getFilenameForUri(uri), records);
        }).then(() => callback(null, true), callback);
    },

    unlock: function(uri, lock, callback) {
        transaction(this, async () => {
            const path = this.getFilenameForUri(uri);
            const records = await readLocks(path);
            const remaining = records.filter(other => other.token !== lock.token);
            if (remaining.length === records.length) return false;
            await save(path, remaining);
            return true;
        }).then(found => callback(null, found), callback);
    }
});
