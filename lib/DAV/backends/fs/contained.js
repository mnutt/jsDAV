"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { Forbidden } = require("../../../shared/exceptions");

// The configured root is trusted. Descendants may be created by other users.
module.exports = async function contained(root, target, allowMissing) {
    const relative = path.relative(root, target);
    if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative))
        throw new Forbidden("Resource is outside the filesystem root");
    let current = path.resolve(root);
    const parts = relative.split(path.sep).filter(Boolean);
    for (const part of parts) {
        if (part.startsWith(".jsdav-upload-")) throw new Forbidden("Private upload staging area");
        current = path.join(current, part);
        let stat;
        try {
            stat = await fs.lstat(current);
        } catch (err) {
            if (allowMissing && err.code === "ENOENT") return;
            throw err;
        }
        if (stat.isSymbolicLink()) throw new Forbidden("Symbolic links are not served");
    }
};
