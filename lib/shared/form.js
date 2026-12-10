"use strict";

const Busboy = require("busboy");
const { pipeline } = require("node:stream/promises");
const { BadRequest } = require("./exceptions");

module.exports = function readForm(req, destination, limit, callback) {
    const source = req.$rawBody ? require("node:stream").Readable.from([req.$rawBody]) : req;
    const { tooLarge } = require("./body");
    let total = 0;
    let parser;
    try {
        parser = Busboy({ headers: req.headers, limits: { files: 1, fields: 128, fieldSize: limit, fileSize: destination ? Infinity : limit + 1 } });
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
            source.unpipe(parser);
            source.resume();
            parser.destroy();
        }
        callback(err, fields, file);
    }

    function aborted() { complete(new BadRequest("Incomplete form")); }

    parser.on("fieldsLimit", () => complete(tooLarge()));
    parser.on("field", (name, value, info) => {
        total += Buffer.byteLength(value);
        if (total > limit || info.valueTruncated) return complete(tooLarge());
        fields[name] = value.trim();
    });
    parser.on("file", (field, input, info) => {
        file = { name: info.filename };
        input.on("error", err => complete(new BadRequest(err.message)));
        if (destination) {
            write = pipeline(input, destination);
            write.catch(complete);
        } else {
            input.on("data", chunk => {
                total += chunk.length;
                if (total > limit) return complete(tooLarge());
                chunks.push(chunk);
            });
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

    source.pipe(parser);
};
