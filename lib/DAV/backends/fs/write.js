"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const contained = require("./contained");
const { pipeline } = require("node:stream/promises");
const { Forbidden } = require("../../../shared/exceptions");

// Stage on the destination filesystem so rename publishes a complete file.
async function publish(root, target, file) {
    await contained(root, target, true);
    let previous;
    try { previous = await fs.lstat(target); }
    catch (err) { if (err.code !== "ENOENT") throw err; }
    if (previous) {
        if (!previous.isFile()) throw new Forbidden("Expected a regular file");
        await fs.access(target, fs.constants.W_OK);
        const staged = await fs.stat(file);
        if (previous.uid !== staged.uid || previous.gid !== staged.gid)
            await fs.chown(file, previous.uid, previous.gid);
        await fs.chmod(file, previous.mode & 0o777);
    }
    await fs.rename(file, target);
}
exports.publish = publish;

async function replace(root, target, write) {
    await contained(root, target, true);
    const dir = await fs.mkdtemp(path.join(path.dirname(target), ".jsdav-upload-"));
    const file = path.join(dir, "body");
    try {
        await write(file);
        await publish(root, target, file);
    } finally {
        await fs.rm(dir, { recursive: true, force: true });
    }
}

exports.buffer = function(root, target, data, encoding, callback) {
    replace(root, target, file => fs.writeFile(file, data, encoding)).then(() => callback(), callback);
};

exports.stream = function(root, target, input, callback) {
    replace(root, target, file => pipeline(input, require("node:fs").createWriteStream(file)))
        .then(() => callback(), callback);
};

exports.request = function(root, target, handler, encoding, callback) {
    replace(root, target, file => new Promise((resolve, reject) => {
        const output = require("node:fs").createWriteStream(file);
        const req = handler.httpRequest;
        function aborted() { output.destroy(new Error("Upload interrupted")); }
        output.once("error", reject);
        output.once("close", () => req.removeListener("aborted", aborted));
        req.once("aborted", aborted);
        if (req.aborted) return aborted();
        handler.getRequestBody(encoding, output, false, err => {
            if (err) {
                output.destroy();
                reject(err);
            } else resolve();
        });
    })).then(() => callback(), callback);
};
