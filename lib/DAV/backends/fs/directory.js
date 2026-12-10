/*
 * @package jsDAV
 * @subpackage DAV
 * @copyright Copyright(c) 2011 Ajax.org B.V. <info AT ajax DOT org>
 * @author Mike de Boer <info AT mikedeboer DOT nl>
 * @license http://github.com/mikedeboer/jsDAV/blob/master/LICENSE MIT License
 */
"use strict";

var jsDAV_FS_Node = require("./node");
var jsDAV_FS_File = require("./file");
var jsDAV_Collection = require("./../../collection");
var jsDAV_iQuota = require("./../../interfaces/iQuota");

var write = require("./write");
var Fs = require("fs");
var Path = require("path");
var Exc = require("./../../../shared/exceptions");
var Util = require("./../../../shared/util");

var jsDAV_FS_Directory = module.exports = jsDAV_FS_Node.extend(jsDAV_Collection, jsDAV_iQuota, {
    initialize: function(path, root) {
        this.root = root;
        this.path = path;
    },

    /**
     * Creates a new file in the directory
     *
     * data is a Buffer resource
     *
     * @param {String} name Name of the file
     * @param {Buffer} data Initial payload
     * @param {String} [enc]
     * @param {Function} cbfscreatefile
     * @return void
     */
    createFile: function(name, data, enc, cbfscreatefile) {
        var newPath = Path.join(this.path, name);
        if (data.length === 0) {
            data = new Buffer(0);
            enc  = "binary";
        }
        write.buffer(this.root || this.path, newPath, data, enc || "utf8", cbfscreatefile);
    },

    /**
     * Creates a new file in the directory whilst writing to a stream instead of
     * from Buffer objects that reside in memory.
     *
     * @param {jsDAV_Handler} handler
     * @param {String} name Name of the file
     * @param {String} [enc]
     * @param {Function} cbfscreatefile
     * @return void
     */
    createFileStream: function(handler, name, enc, cbfscreatefile) {
        // is it a chunked upload?
        var size = handler.httpRequest.headers["x-file-size"];
        if (size) {
            this.writeFileChunk(handler, name, enc, cbfscreatefile);
        }
        else {
            var newPath = Path.join(this.path, name);
            write.request(this.root || this.path, newPath, handler, enc, cbfscreatefile);
        }
    },

    /**
     * Creates a new file in the directory whilst writing to a stream instead of
     * from Buffer objects that reside in memory. The difference with
     * `createFileStream()` is that this function requires a Stream as
     *
     * @param {String} name Name of the file
     * @param {Stream} stream Read-Stream of a file resource
     * @param {String} [enc]
     * @param {Function} cbfscreatefile
     * @return void
     */
    createFileStreamRaw: function(name, stream, enc, cbfscreatefile) {
        var newPath = Path.join(this.path, name);
        write.stream(this.root || this.path, newPath, stream, cbfscreatefile);
    },

    writeFileChunk: function(handler, filename, type, cbfswritechunk) {
        const sizeHeader = handler.httpRequest.headers["x-file-size"];
        const size = Number(sizeHeader);
        if (!/^\d+$/.test(sizeHeader) || !Number.isSafeInteger(size))
            return cbfswritechunk(new Exc.BadRequest("Invalid chunked upload size"));
        if (!filename || filename !== Path.basename(filename) || filename === "." || filename === "..")
            return cbfswritechunk(new Exc.BadRequest("Invalid upload destination"));

        const destination = Path.join(this.path, filename);
        const uploads = handler.server.chunkedUploads;
        let track = uploads[destination];
        if (track && (track.busy || track.size !== size))
            return cbfswritechunk(new Exc.Conflict("Conflicting chunked upload"));
        if (!track) track = uploads[destination] = { size, bytes: 0 };
        clearTimeout(track.timeout);
        track.busy = true;
        const root = this.root || this.path;

        async function discard() {
            if (uploads[destination] === track) delete uploads[destination];
            if (track.dir) await Fs.promises.rm(track.dir, { recursive: true, force: true });
        }
        async function append() {
            try {
                if (!track.dir) track.dir = await Fs.promises.mkdtemp(Path.join(Path.dirname(destination), ".jsdav-upload-"));
                const staged = Path.join(track.dir, "body");
                await new Promise((resolve, reject) => {
                    const stream = Fs.createWriteStream(staged, { flags: "a" });
                    stream.once("error", reject);
                    handler.getRequestBody(type, stream, false, err => err ? reject(err) : resolve());
                });
                track.bytes = (await Fs.promises.stat(staged)).size;
                if (track.bytes > size) throw new Exc.BadRequest("Upload exceeds declared size");
                if (track.bytes === size) {
                    await write.publish(root, destination, staged);
                    await discard();
                } else {
                    handler.chunkPending = true;
                    track.busy = false;
                    track.timeout = setTimeout(() => discard().catch(console.error), 600000);
                    track.timeout.unref();
                }
            } catch (err) {
                await discard();
                throw err;
            }
        }
        append().then(() => cbfswritechunk(), cbfswritechunk);
    },

    /**
     * Creates a new subdirectory
     *
     * @param {String} name
     * @return void
     */
    createDirectory: function(name, cbfscreatedir) {
        var newPath = Path.join(this.path, name);
        Fs.mkdir(newPath, "0755", cbfscreatedir);
    },

    /**
     * Returns a specific child node, referenced by its name
     *
     * @param {String} name
     * @throws Sabre_DAV_Exception_FileNotFound
     * @return Sabre_DAV_INode
     */
    getChild: function(name, cbfsgetchild) {
        if (name.startsWith(".jsdav-upload-")) return cbfsgetchild(new Exc.Forbidden("Private upload staging area"));
        var path = Path.join(this.path, name);

        Fs.stat(path, function(err, stat) {
            if (err || typeof stat == "undefined") {
                return cbfsgetchild(new Exc.FileNotFound("File with name "
                    + path + " could not be located"));
            }
            cbfsgetchild(null, stat.isDirectory()
                ? jsDAV_FS_Directory.new(path)
                : jsDAV_FS_File.new(path))
        });
    },

    /**
     * Returns an array with all the child nodes
     *
     * @return jsDAV_iNode[]
     */
    getChildren: function(cbfsgetchildren) {
        Fs.readdir(this.path, { withFileTypes: true }, (err, entries) => {
            if (err) return cbfsgetchildren(err);
            var nodes = entries.filter(entry => !entry.isSymbolicLink() && !entry.name.startsWith(".jsdav-upload-")).map(entry => {
                var node = entry.isDirectory() ? jsDAV_FS_Directory : jsDAV_FS_File;
                return node.new(Path.join(this.path, entry.name), this.root);
            });
            cbfsgetchildren(null, nodes);
        });
    },

    /**
     * Deletes all files in this directory, and then itself
     *
     * @return void
     */
    "delete": function(cbfsdel) {
        Fs.rm(this.path, { recursive: true }, cbfsdel);
    },

    /**
     * Returns available diskspace information
     *
     * @return array
     */
    getQuotaInfo: function(cbfsquota) {
        if (!("statvfs" in Fs))
            return cbfsquota(null, [0, 0]);
        if (this.$statvfs) {
            return cbfsquota(null, [
                (this.$statvfs.blocks - this.$statvfs.bfree),// * this.$statvfs.bsize,
                this.$statvfs.bavail// * this.$statvfs.bsize
            ]);
        }
        Fs.statvfs(this.path, function(err, statvfs) {
            if (err || !statvfs)
                return cbfsquota(err, [0, 0]);
            //_self.$statvfs = statvfs;
            cbfsquota(null, [
                (statvfs.blocks - statvfs.bfree),// * statvfs.bsize,
                statvfs.bavail// * statvfs.bsize
            ]);
        });
    }
});
