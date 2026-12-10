/*
 * @package jsDAV
 * @subpackage DAV
 * @copyright Copyright(c) 2011 Ajax.org B.V. <info AT ajax DOT org>
 * @author Mike de Boer <info AT mikedeboer DOT nl>
 * @license http://github.com/mikedeboer/jsDAV/blob/master/LICENSE MIT License
 */
"use strict";

var jsDAV_Tree = require("./../../tree");
var jsDAV_FS_Directory = require("./directory");
var jsDAV_FS_File = require("./file");

var contained = require("./contained");
var Fs = require("fs");
var Path = require("path");
var Util = require("./../../../shared/util");
var Exc = require("./../../../shared/exceptions");

/**
 * jsDAV_FS_Tree
 *
 * Creates this tree
 * Supply the path you'd like to share.
 *
 * @param {String} basePath
 * @contructor
 */
var jsDAV_FS_Tree = module.exports = jsDAV_Tree.extend({
    // Filesystem move implementations replace a file using rename.
    supportsFileReplacement: true,

    fileType: jsDAV_FS_File,
    directoryType: jsDAV_FS_Directory,

    // Subclasses can hide additional directory entries from listings.
    listEntry: function(name) { return true; },

    createNode: function(path, isDirectory) {
        var type = isDirectory ? this.directoryType : this.fileType;
        var root = this.sandbox || this.basePath;
        var node = type.new(path, root);
        node.tree = this;
        node.root = root;
        return node;
    },

    initialize: function(basePath) {
        this.basePath = basePath;
    },

    /**
     * Returns a new node for the given path
     *
     * @param {String} path
     * @return void
     */
    getNodeForPath: function(path, cbfstree) {
        this.lookupFilesystemNode(this.getRealPath(path), cbfstree);
    },

    lookupFilesystemNode: function(realPath, cbfstree) {
        var nicePath = this.stripSandbox(realPath);
        if (!this.insideSandbox(realPath))
            return cbfstree(new Exc.Forbidden("You are not allowed to access " + nicePath));

        var root = this.sandbox || this.basePath;
        contained(root, realPath).then(() => Fs.promises.stat(realPath)).then(stat => {
            cbfstree(null, this.createNode(realPath, stat.isDirectory()));
        }, err => cbfstree(err.code === "ENOENT" ? new Exc.FileNotFound(nicePath) : err));
    },

    /**
     * Returns the real filesystem path for a webdav url.
     *
     * @param {String} publicPath
     * @return string
     */
    getRealPath: function(publicPath) {
        return Path.join(this.basePath, Util.trim(publicPath, Path.sep));
    },

    /**
     * Copies a file or directory.
     *
     * This method must work recursively and delete the destination
     * if it exists
     *
     * @param {String} source
     * @param {String} destination
     * @return void
     */
    copy: function(source, destination, cbfscopy) {
        source      = this.getRealPath(source);
        destination = this.getRealPath(destination);
        this.realCopy(source, destination, cbfscopy);
    },

    /**
     * Used by self::copy
     *
     * @param {String} source
     * @param {String} destination
     * @return void
     */
    realCopy: function(source, destination, cbfsrcopy) {
        var root = this.sandbox || this.basePath;
        Fs.promises.cp(source, destination, {
            recursive: true,
            filter: async (from, to) => {
                await contained(root, from);
                await contained(root, to, true);
                return true;
            }
        }).then(() => cbfsrcopy(), cbfsrcopy);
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
            Fs.rename(source, destination, function(err) {
                cbfsmove(err, source, destination);
            });
        }, cbfsmove);
    }
});
