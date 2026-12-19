import {TestBed} from '@angular/core/testing';
import {BehaviorSubject} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {Device} from '../../types';
import {DeviceManagerService} from './device-manager.service';
import {RemoteLunaService} from './remote-luna.service';
import {RepositorySourcesService} from './repository-sources.service';
import {RepositorySyncService} from './repository-sync.service';

const tv: Device = {name: 'LG G5', host: 'tv.example.test', port: 22, username: 'root', profile: 'ose'};
const source = {url: 'https://example.test/repo.json', name: 'Restored'};
const backup = JSON.stringify({format: 'webos-dev-manager.repository-sources', version: 1, sources: [source]});
const response = (urls: string[], removed: string[]) => ({protocol: 1, tvReady: true, urls, removed});

describe('Repository source sync', () => {
    let devices: BehaviorSubject<Device[] | null>;
    const call = vi.fn<(device: Device, uri: string, change: {add: string[]}) => Promise<ReturnType<typeof response>>>();

    beforeEach(() => {
        vi.useFakeTimers();
        const values = new Map([['tuneratlas.source-sync.device', JSON.stringify([tv.name, tv.host, tv.port])]]);
        vi.stubGlobal('localStorage', {
            getItem: (key: string) => values.get(key) ?? null,
            setItem: (key: string, value: string) => values.set(key, value),
            removeItem: (key: string) => values.delete(key),
        });
        devices = new BehaviorSubject<Device[] | null>(null);
        call.mockReset();
        TestBed.configureTestingModule({providers: [
            {provide: DeviceManagerService, useValue: {devices$: devices}},
            {provide: RemoteLunaService, useValue: {call}},
        ]});
    });

    afterEach(() => {
        TestBed.resetTestingModule();
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it('sends an offline backup restore as an explicit addition when the TV returns', async () => {
        const sync = TestBed.inject(RepositorySyncService);
        const sources = TestBed.inject(RepositorySourcesService);
        expect(sources.restoreBackup(backup)).toBe(1);
        expect(call).not.toHaveBeenCalled();
        call.mockResolvedValue(response([source.url], []));
        devices.next([tv]);
        expect(sync.device()).toEqual(tv);
        expect(await sync.sync()).toBe(true);
        expect(call.mock.calls[0][2].add).toEqual([source.url]);
        expect(sources.sources().some(item => item.name === source.name)).toBe(true);
    });

    it('preserves a backup restored while an older reply carries a TV deletion', async () => {
        const sync = TestBed.inject(RepositorySyncService);
        const sources = TestBed.inject(RepositorySourcesService);
        devices.next([tv]);
        let finish!: (value: ReturnType<typeof response>) => void;
        call.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
        let onTV = false;
        call.mockImplementation(async (_device, _uri, change) => {
            if (change.add.includes(source.url)) onTV = true;
            return onTV ? response([source.url], []) : response([], [source.url]);
        });
        const first = sync.sync();
        sources.restoreBackup(backup);
        finish(response([], [source.url]));
        await first;
        expect(sources.sources().some(item => item.url === source.url)).toBe(true);
        await sync.sync();
        expect(call.mock.calls.some(([, , change]) => change.add.includes(source.url))).toBe(true);
        expect(sources.sources().some(item => item.url === source.url)).toBe(true);
    });
});
