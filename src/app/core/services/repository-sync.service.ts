import {computed, DestroyRef, inject, Injectable, NgZone, signal} from '@angular/core';
import {takeUntilDestroyed, toSignal} from '@angular/core/rxjs-interop';
import {timer} from 'rxjs';
import {Device} from '../../types';
import {DeviceManagerService} from './device-manager.service';
import {LunaResponse, RemoteLunaService} from './remote-luna.service';
import {RepositorySourcesService} from './repository-sources.service';
import {normalizeRepositoryUrl} from './repository-url';

const storageKey = 'tuneratlas.source-sync.device';
const additionsKey = 'tuneratlas.source-sync.pending-sources';
const service = 'luna://org.webosbrew.hbchannel.service/tunerAtlasSources';

interface SourceReply extends LunaResponse {
    protocol: number;
    tvReady: boolean;
    urls: string[];
    removed: string[];
}

@Injectable({providedIn: 'root'})
export class RepositorySyncService {
    private readonly luna = inject(RemoteLunaService);
    private readonly sources = inject(RepositorySourcesService);
    private readonly devices = toSignal(inject(DeviceManagerService).devices$);
    private readonly target = signal(this.loadTarget());
    private readonly additions = this.loadAdditions();
    private pending?: Promise<void>;
    readonly targetId = this.target.asReadonly();
    readonly eligible = computed(() => (this.devices() ?? []).filter(device => device.username === 'root'));
    readonly device = computed(() => this.eligible().find(device => this.deviceId(device) === this.target()));
    readonly status = signal('');
    readonly busy = signal(false);

    constructor() {
        const zone = inject(NgZone);
        const destroyRef = inject(DestroyRef);
        this.sources.additions$.pipe(takeUntilDestroyed(destroyRef)).subscribe(urls => {
            if (!urls.length) return;
            urls.forEach(url => this.additions.add(url));
            this.saveAdditions();
            if (this.device()) void this.sync();
        });
        zone.runOutsideAngular(() => {
            timer(0, 30_000).pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
                if (this.device() && !this.pending) zone.run(() => void this.sync());
            });
        });
    }

    deviceId(device: Device): string {
        return JSON.stringify([device.name, device.host, device.port]);
    }

    setTarget(id: string): void {
        if (this.pending) return;
        try {
            if (id) localStorage.setItem(storageKey, id);
            else localStorage.removeItem(storageKey);
            this.target.set(id);
            this.status.set('');
            if (id) void this.sync();
        } catch {
            this.status.set('The TV sync setting could not be saved.');
        }
    }

    async sync(change: {remove?: string[]} = {}): Promise<boolean> {
        while (this.pending) await this.pending;
        const device = this.device();
        if (!device) {
            this.status.set('The selected TV is unavailable.');
            return false;
        }
        this.busy.set(true);
        this.status.set('Checking package sources on the TV…');
        let success = false;
        this.pending = this.exchange(device, change).then(() => {
            const checked = new Date().toLocaleTimeString();
            this.status.set(`Package sources are in sync. Last checked at ${checked}.`);
            success = true;
        }).catch(error => {
            this.status.set(error instanceof Error ? error.message : 'Package sources could not be synchronized.');
        }).finally(() => {
            this.pending = undefined;
            this.busy.set(false);
        });
        await this.pending;
        return success;
    }

    private async exchange(device: Device, change: {remove?: string[]}): Promise<void> {
        const seed = this.sources.sources().filter(source => !source.builtIn).map(source => source.url);
        const add = seed.filter(url => this.additions.has(url));
        const reply = await this.luna.call<SourceReply>(device, service, {seed, add, ...change}, false).catch(() => {
            throw new Error('Could not reach source sync on the TV. Check the connection and the Homebrew Catalog Browser Mod.');
        });
        if (reply.protocol !== 1 || !reply.tvReady) {
            throw new Error('Open the updated Homebrew Catalog Browser Mod on the TV once to enable source sync.');
        }
        if (!Array.isArray(reply.urls) || !Array.isArray(reply.removed) ||
            reply.urls.length > 100 || reply.removed.length > 200 ||
            ![...reply.urls, ...reply.removed].every(url => typeof url === 'string')) {
            throw new Error('The TV returned an invalid source list.');
        }
        if (this.deviceId(device) !== this.target()) return;
        const present = new Set(reply.urls.map(normalizeRepositoryUrl));
        const removed = reply.removed.map(normalizeRepositoryUrl);
        const confirmed = [...add.filter(url => present.has(url)), ...(change.remove ?? []).filter(url => removed.includes(url))];
        const confirmedSet = new Set(confirmed);
        this.sources.applyTVSources(reply.urls, removed.filter(url => !this.additions.has(url) || confirmedSet.has(url)));
        for (const url of confirmed) this.additions.delete(url);
        if (confirmed.length) this.saveAdditions();
    }

    private loadTarget(): string {
        try { return localStorage.getItem(storageKey) ?? ''; }
        catch { return ''; }
    }

    private loadAdditions(): Set<string> {
        try {
            const value: unknown = JSON.parse(localStorage.getItem(additionsKey) ?? '[]');
            if (Array.isArray(value)) return new Set(value.filter((url): url is string => typeof url === 'string'));
        } catch { /* Start with an empty queue if storage is unavailable. */ }
        return new Set();
    }

    private saveAdditions(): void {
        try { localStorage.setItem(additionsKey, JSON.stringify([...this.additions])); }
        catch { /* Pending additions remain available for this session. */ }
    }
}
