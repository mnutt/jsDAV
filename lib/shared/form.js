"use strict";

const Busboy = require("busboy");
const { pipeline } = require("node:stream/promises");
const { BadRequest } = require("./exceptions");

module.exports = function readForm(req, destination, callback) {
    let parser;
    try {
        parser = Busboy({ headers: req.headers, limits: { files: 1 } });
    } catch (err) {
        if (destination) destination.destroy();
        return callback(new BadRequest(err.message));
    }

    const fields = Object.create(null);
    const chunks = [];
    let file;
    let write;
    let finished = false;

    function complete(err) {
        if (finished) return;
        finished = true;
        req.removeListener("aborted", aborted);
        if (destination) destination.removeListener("error", complete);
        if (err) {
            if (destination && !destination.destroyed) destination.destroy();
            parser.destroy();
        }
        callback(err, fields, file);
    }

    function aborted() { complete(new BadRequest("Incomplete form")); }

    parser.on("field", (name, value) => { fields[name] = value.trim(); });
    parser.on("file", (field, input, info) => {
        file = { name: info.filename };
        input.on("error", err => complete(new BadRequest(err.message)));
        if (destination) {
            write = pipeline(input, destination);
            write.catch(complete);
        } else {
            input.on("data", chunk => chunks.push(chunk));
        }
    });
    parser.on("error", err => complete(new BadRequest(err.message)));
    parser.on("close", () => {
        if (finished) return;
        if (destination && !write) return complete(new BadRequest("Missing form file"));
        if (write) return write.then(() => complete(null), complete);
        if (file) file.data = Buffer.concat(chunks);
        complete(null);
    });
    if (destination) destination.once("error", complete);
    req.once("aborted", aborted);
    if (req.aborted) return aborted();

    // The DAV handler can receive body data while it awaits authorization.
    req.streambuffer.ondata(chunk => {
        if (!finished && !parser.write(chunk)) {
            req.pause();
            parser.once("drain", () => req.resume());
        }
    });
    req.streambuffer.onend(() => { if (!finished) parser.end(); });
};
