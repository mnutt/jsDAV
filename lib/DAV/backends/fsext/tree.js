/*
 * @package jsDAV
 * @subpackage DAV
 * @copyright Copyright(c) 2013 Mike de Boer. <info AT mikedeboer DOT nl>
 * @author Mike de Boer <info AT mikedeboer DOT nl>
 * @license http://github.com/mikedeboer/jsDAV/blob/master/LICENSE MIT License
 */
"use strict";

var jsDAV_FS_Tree = require("./../fs/tree");
var jsDAV_FSExt_File = require("./file");
var jsDAV_FSExt_Directory = require("./directory");

var contained = require("../fs/contained");
var Fs = require("fs");
var Exc = require("./../../../shared/exceptions");
var Util = require("./../../../shared/util");

var jsDAV_FSExt_Tree = module.exports = jsDAV_FS_Tree.extend({
    /**
     * Returns a new node for the given path
     *
     * @param {String} path
     * @return void
     */
    getNodeForPath: function(path, cbfstree) {
        var realPath = this.getRealPath(path);
        var nicePath = this.stripSandbox(realPath);
        if (!this.insideSandbox(realPath))
            return cbfstree(new Exc.Forbidden("You are not allowed to access " + nicePath));

        var root = this.sandbox || this.basePath;
        contained(root, realPath).then(() => Fs.promises.stat(realPath)).then(function(stat) {
            cbfstree(null, stat.isDirectory()
                ? jsDAV_FSExt_Directory.new(realPath, root)
                : jsDAV_FSExt_File.new(realPath, root))
        }, err => cbfstree(err.code === "ENOENT" ? new Exc.FileNotFound(nicePath) : err));
    },

    /**
     * Moves a file or directory recursively.
     *
     * If the destination exists, delete it first.
     *
     * @param {String} source
     * @param {String} destination
     * @return void
     */
    move: function(source, destination, cbfsmove) {
        source      = this.getRealPath(source);
        destination = this.getRealPath(destination);
        var root = this.sandbox || this.basePath;
        Promise.all([contained(root, source), contained(root, destination, true)]).then(function() {
            Fs.stat(source, function(err, stat) {
                if (!Util.empty(err))
                    return cbfsmove(new Exc.FileNotFound("File at location " + source + " not found"));

                var isDir = stat.isDirectory();
                var node = isDir
                    ? jsDAV_FSExt_Directory.new(source, root)
                    : jsDAV_FSExt_File.new(source, root);
                node.getResourceData(function(err, data) {
                    if (err)
                        return cbfsmove(err, source, destination);

                    Fs.rename(source, destination, function(err) {
                        if (err)
                            return cbfsmove(err, source, destination);

                        node = isDir
                            ? jsDAV_FSExt_Directory.new(destination, root)
                            : jsDAV_FSExt_File.new(destination, root);
                        node.putResourceData(data, function(err) {
                            cbfsmove(err, source, destination);
                        });
                    });
                });
            });
        }, cbfsmove);
    }
});
