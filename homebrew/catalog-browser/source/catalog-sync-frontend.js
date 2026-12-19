(function () {
    'use strict';

    var key = 'repositoriesConfig';
    var pendingKey = 'tunerAtlasPendingSourcesV2';
    var eventName = 'tunerAtlasSourcesChanged';
    var queued = loadQueue();
    var inFlight = false;
    var ready = false;
    var defaults = [
        'https://repo.webosbrew.org/api/apps.json',
        'https://repo.webosbrew.org/api/non-free/apps.json'
    ];

    function config() {
        try { return JSON.parse(window.localStorage[key] || '{"repositories":[]}'); }
        catch (error) { return {repositories: []}; }
    }

    function loadQueue() {
        try {
            var pending = JSON.parse(window.localStorage[pendingKey] || '[]');
            return Array.isArray(pending) ? pending : [];
        } catch (error) { return []; }
    }

    function saveQueue() {
        window.localStorage[pendingKey] = JSON.stringify(queued);
    }

    function address(value) {
        if (typeof value !== 'string' || value.length > 2048 || !/^https:\/\//i.test(value) ||
            /[\s\\#]/.test(value) || /^https:\/\/[^/]*@/i.test(value)) return null;
        var link = document.createElement('a');
        link.href = value;
        if (!link.hostname || defaults.indexOf(link.href) >= 0) return null;
        return link.href;
    }

    function urls(repositories) {
        return (repositories || []).map(function (source) { return address(source.url); })
            .filter(function (url, index, list) { return url && list.indexOf(url) === index; });
    }

    function apply(response) {
        var current = config();
        var existing = current.repositories || [];
        var merged = existing.filter(function (item) { return !address(item.url); });
        response.urls.forEach(function (url) {
            var previous = existing.filter(function (item) { return address(item.url) === url; })[0];
            merged.push(previous || {url: url});
        });
        if (JSON.stringify(existing) !== JSON.stringify(merged)) {
            current.repositories = merged;
            window.localStorage[key] = JSON.stringify(current);
            window.dispatchEvent(new Event(eventName));
        }
    }

    function sync() {
        if (inFlight || !window.webOS || !window.webOS.service) return;
        inFlight = true;
        var action = queued[0];
        var request = action || {};
        var seed = !ready;
        window.webOS.service.request('luna://org.webosbrew.hbchannel.service', {
            method: 'tunerAtlasSources',
            parameters: {tvReady: true, seed: seed ? urls(config().repositories) : [], add: request.add || [], remove: request.remove || []},
            onSuccess: function (response) {
                inFlight = false;
                if (response.protocol !== 1 || !response.tvReady || !Array.isArray(response.urls)) return;
                ready = true;
                if (action) {
                    queued.shift();
                    saveQueue();
                }
                if (queued.length) sync();
                else apply(response);
            },
            onFailure: function () { inFlight = false; }
        });
    }

    window.tunerAtlasCatalogSync = {
        change: function (action, value) {
            var url = address(value);
            if (!url || (action !== 'add' && action !== 'remove')) return;
            var delta = {};
            delta[action] = [url];
            queued.push(delta);
            saveQueue();
            sync();
        }
    };

    window.addEventListener('load', sync);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) sync(); });
    window.setInterval(function () { if (!document.hidden) sync(); }, 15000);
}());
