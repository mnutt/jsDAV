/*
 * @package jsDAV
 * @subpackage DAV
 * @copyright Copyright(c) 2011 Ajax.org B.V. <info AT ajax.org>
 * @author Mike de Boer <info AT mikedeboer DOT nl>
 * @license http://github.com/mikedeboer/jsDAV/blob/master/LICENSE MIT License
 */
var jsDAV = require("../lib/jsdav");
var creds = require("./credentials").dropbox;

// Use a Dropbox API v2 OAuth access token or refresh token.
jsDAV.createServer({
    type: "dropbox",
    app_key: creds.app.app_key,
    app_secret: creds.app.app_secret,
    access_token: creds.access_token,
    refresh_token: creds.refresh_token
}, 8000);
