/*
 * @package jsDAV
 * @subpackage DAV
 * @copyright Copyright(c) 2013 Mike de Boer. <info AT mikedeboer DOT nl>
 * @author Mike de Boer <info AT mikedeboer DOT nl>
 * @license http://github.com/mikedeboer/jsDAV/blob/master/LICENSE MIT License
 */
"use strict";

var jsDAV_FS_Directory = require("./../fs/directory");
var jsDAV_FSExt_File = require("./file");
var jsDAV_FSExt_Node = require("./node");

var Fs = require("fs");
var Path = require("path");
var Exc = require("./../../../shared/exceptions");
var Util = require("./../../../shared/util");

function afterCreateFile(name, cbfscreatefile, err) {
    if (err)
        return cbfscreatefile(err);

    var stream = Fs.createReadStream(Path.join(this.path, name));
    Util.createHashStream(stream, function(err, hash) {
        if (err)
            return cbfscreatefile(err);
        cbfscreatefile(null, '"' + hash + '"');
    });
}

var jsDAV_FSExt_Directory = module.exports = jsDAV_FS_Directory.extend(jsDAV_FSExt_Node, {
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
        jsDAV_FS_Directory.createFile.call(this, name, data, enc,
            afterCreateFile.bind(this, name, cbfscreatefile));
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
        jsDAV_FS_Directory.createFileStream.call(this, handler, name, enc, err => {
            if (err || handler.chunkPending) return cbfscreatefile(err);
            afterCreateFile.call(this, name, cbfscreatefile);
        });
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
        jsDAV_FS_Directory.createFileStreamRaw.call(this, name, stream, enc,
            afterCreateFile.bind(this, name, cbfscreatefile));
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

        var root = this.root;
        Fs.lstat(path, function(err, stat) {
            if (err || typeof stat == "undefined") {
                return cbfsgetchild(new Exc.FileNotFound("File with name "
                    + path + " could not be located"));
            }
            if (stat.isSymbolicLink()) return cbfsgetchild(new Exc.Forbidden("Symbolic links are not served"));
            cbfsgetchild(null, stat.isDirectory()
                ? jsDAV_FSExt_Directory.new(path, root)
                : jsDAV_FSExt_File.new(path, root))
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
            var nodes = entries.filter(entry => !entry.isSymbolicLink() && !entry.name.startsWith(".jsdav-upload-") && entry.name !== this.PROPS_DIR).map(entry => {
                var node = entry.isDirectory() ? jsDAV_FSExt_Directory : jsDAV_FSExt_File;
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
        var self = this;
        Fs.rm(this.path, { recursive: true }, function(err) {
            if (err)
                return cbfsdel(err);
            self.deleteResourceData(cbfsdel);
        });
    }
});
