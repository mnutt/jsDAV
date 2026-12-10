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
    fileType: jsDAV_FSExt_File,
    directoryType: jsDAV_FSExt_Directory,
    listEntry: function(name) { return name !== jsDAV_FSExt_File.PROPS_DIR; },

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
        Promise.all([contained(root, source), contained(root, destination, true)]).then(() => {
            Fs.stat(source, (err, stat) => {
                if (!Util.empty(err))
                    return cbfsmove(new Exc.FileNotFound("File at location " + source + " not found"));

                var isDir = stat.isDirectory();
                var node = this.createNode(source, isDir);
                node.getResourceData((err, data) => {
                    if (err)
                        return cbfsmove(err, source, destination);

                    Fs.rename(source, destination, err => {
                        if (err)
                            return cbfsmove(err, source, destination);

                        node = this.createNode(destination, isDir);
                        node.putResourceData(data, function(err) {
                            cbfsmove(err, source, destination);
                        });
                    });
                });
            });
        }, cbfsmove);
    }
});
