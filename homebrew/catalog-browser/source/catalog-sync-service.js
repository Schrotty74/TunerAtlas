'use strict';

var fs = require('fs');
var parseURL = require('url').parse;
var statePath = '/var/lib/webosbrew/tuneratlas-sources.json';
var defaultSource = 'https://repo.webosbrew.org/api/apps.json';
var nonFreeSource = 'https://repo.webosbrew.org/api/non-free/apps.json';

function urls(values) {
    if (!Array.isArray(values) || values.length > 200) throw new Error('Invalid source list.');
    var result = [];
    values.forEach(function (value) {
        if (typeof value !== 'string' || value.length > 2048 || !/^https:\/\//i.test(value) || /[\s\\#]/.test(value)) {
            throw new Error('Invalid HTTPS catalog address.');
        }
        var parsed = parseURL(value);
        if (!parsed.hostname || parsed.auth || parsed.hash) throw new Error('Invalid HTTPS catalog address.');
        var address = parsed.href;
        if (address !== defaultSource && address !== nonFreeSource && result.indexOf(address) < 0) result.push(address);
    });
    return result;
}

function read() {
    try {
        var state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
        return {urls: urls(state.urls), removed: urls(state.removed), tvReady: state.tvReady === true};
    } catch (error) {
        if (error.code === 'ENOENT') return {urls: [], removed: [], tvReady: false};
        throw error;
    }
}

function persist(state) {
    try { fs.mkdirSync('/var/lib/webosbrew', 493); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    var tmp = statePath + '.' + process.pid;
    try {
        fs.writeFileSync(tmp, JSON.stringify(state), {mode: 384, flag: 'wx'});
        fs.renameSync(tmp, statePath);
    } finally {
        try { fs.unlinkSync(tmp); }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
}

module.exports = function registerCatalogSync(service, respond) {
    service.register('tunerAtlasSources', respond(function (message) {
        return Promise.resolve().then(function () {
            var payload = message.payload || {};
            var seed = urls(payload.seed || []);
            var add = urls(payload.add || []);
            var remove = urls(payload.remove || []);
            var state = read();
            var before = JSON.stringify(state);
            if (payload.tvReady === true) state.tvReady = true;
            if (!state.tvReady) return {protocol: 1, tvReady: false, urls: [], removed: []};
            state.removed = state.removed.filter(function (url) { return add.indexOf(url) < 0; });
            remove.forEach(function (url) {
                if (state.removed.indexOf(url) < 0) state.removed.push(url);
            });
            state.urls = urls(state.urls.concat(seed, add).filter(function (url, index, list) {
                return state.removed.indexOf(url) < 0 && list.indexOf(url) === index;
            }));
            if (state.urls.length > 100 || state.removed.length > 200) throw new Error('Too many catalog sources.');
            if (before !== JSON.stringify(state)) persist(state);
            return {protocol: 1, tvReady: true, urls: state.urls, removed: state.removed};
        });
    }));
};
