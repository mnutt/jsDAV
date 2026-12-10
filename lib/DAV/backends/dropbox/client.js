"use strict";

const { Dropbox } = require("dropbox");

function apiPath(path) {
    return path.split("/").filter(Boolean).map(part => "/" + part).join("");
}

function metadata(entry) {
    return {
        path: entry.path_display,
        is_dir: entry[".tag"] === "folder",
        bytes: entry.size,
        modified: entry.server_modified
    };
}

function respond(operation, callback) {
    operation.then(value => callback(200, value), err => callback(err.status || 500, { error: err }));
}

module.exports = function(options) {
    const sdk = new Dropbox({
        accessToken: options.access_token,
        refreshToken: options.refresh_token,
        clientId: options.app_key,
        clientSecret: options.app_secret
    });

    async function list(path) {
        let page = (await sdk.filesListFolder({ path: apiPath(path) })).result;
        const entries = page.entries.map(metadata);
        while (page.has_more) {
            page = (await sdk.filesListFolderContinue({ cursor: page.cursor })).result;
            for (const entry of page.entries) entries.push(metadata(entry));
        }
        return entries;
    }

    return {
        metadata(path, cb) {
            const name = apiPath(path);
            if (!name) return cb(200, { path: "/", is_dir: true });
            respond(sdk.filesGetMetadata({ path: name }).then(r => metadata(r.result)), cb);
        },
        readdir(path, options, cb) { respond(list(path), cb); },
        get(path, cb) {
            respond(sdk.filesDownload({ path: apiPath(path) }).then(r => r.result.fileBinary), cb);
        },
        put(path, data, cb) {
            respond(sdk.filesUpload({ path: apiPath(path), contents: data, mode: "overwrite" }), cb);
        },
        mkdir(path, cb) { respond(sdk.filesCreateFolderV2({ path: apiPath(path) }), cb); },
        rm(path, cb) { respond(sdk.filesDeleteV2({ path: apiPath(path) }), cb); },
        cp(from, to, cb) {
            respond(sdk.filesCopyV2({ from_path: apiPath(from), to_path: apiPath(to) }), cb);
        },
        mv(from, to, cb) {
            respond(sdk.filesMoveV2({ from_path: apiPath(from), to_path: apiPath(to) }), cb);
        }
    };
};
