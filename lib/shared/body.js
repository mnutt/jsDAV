"use strict";

const { Writable, Readable } = require("node:stream");
const { finished } = require("node:stream/promises");
const Exc = require("./exceptions");

exports.limit = options => options.maxBufferedBodyBytes ?? 16 * 1024 * 1024;

exports.tooLarge = function() {
    const err = new Exc.BadRequest("Buffered request exceeds the configured size limit");
    err.code = 413;
    return err;
};

exports.read = function(req, limit, destination, callback) {
    const chunks = [];
    let length = 0;
    const output = destination || new Writable({
        write(chunk, encoding, next) {
            length += chunk.length;
            if (length > limit) return next(exports.tooLarge());
            chunks.push(chunk);
            next();
        }
    });
    const source = req.$rawBody ? Readable.from([req.$rawBody]) : req;
    function fail(err) { output.destroy(err); }
    function abort() { fail(new Exc.BadRequest("Incomplete request body")); }
    source.once("error", fail);
    req.once("aborted", abort);
    const done = finished(output, { cleanup: true });
    if (req.aborted) abort();
    else source.pipe(output);
    done.then(() => finish(null), finish);
    function finish(err) {
        source.removeListener("error", fail);
        req.removeListener("aborted", abort);
        if (err) {
            source.unpipe(output);
            source.resume();
            return callback(err);
        }
        if (!destination) req.$rawBody = Buffer.concat(chunks, length);
        callback(null, req.$rawBody);
    }
};
