import {fetch} from '@tauri-apps/plugin-http';
import {Injectable} from '@angular/core';
import {Observable} from 'rxjs';
import {eq as semverEq, gt as semverGt} from 'semver';
import {keyBy} from "lodash-es";
import {DeviceInfo} from "./device-manager.service";
import semver from "semver/preload";
import {HomebrewChannelConfiguration} from "../../types/luna-apis";
import {fromPromise} from "rxjs/internal/observable/innerFrom";
import {normalizeRepositoryUrl} from './repository-url';

const baseUrl = 'https://repo.webosbrew.org/api';
const requestTimeoutMs = 30_000;

/** One deadline covers both response headers and the complete JSON body. */
async function requestJson(url: string, onResponseUrl?: (url: string) => void): Promise<unknown> {
    const controller = new AbortController();
    const timeoutError = new Error('Repository request timed out after 30 seconds. Please try again.');
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout>;
    const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
            timedOut = true;
            reject(timeoutError);
            controller.abort();
        }, requestTimeoutMs);
    });
    const request = async () => {
        const response = await fetch(url, {signal: controller.signal, cache: 'no-store'});
        if (!response.ok) {
            // Do not wait for an error body (or its cleanup) before reporting the status.
            void response.body?.cancel().catch(() => undefined);
            throw new Error(`Repository request failed (HTTP ${response.status}). Please try again.`);
        }
        onResponseUrl?.(response.url || url);
        try {
            return await response.json();
        } catch (error) {
            if ((error as Error)?.name === 'SyntaxError') {
                throw new Error('Invalid JSON received from the repository. Please try again.', {cause: error});
            }
            throw error;
        }
    };
    try {
        return await Promise.race([request(), deadline]);
    } catch (error) {
        if (timedOut) throw timeoutError;
        throw error instanceof Error ? error : new Error(String(error));
    } finally {
        clearTimeout(timer!);
    }
}

interface CatalogInput {
    paging?: Partial<Record<keyof Paging, unknown>>;
    packages?: unknown;
}

const pagingKeys: (keyof Paging)[] = ['page', 'count', 'maxPage', 'itemsTotal'];

function validatePage(value: unknown): asserts value is RepositoryPage {
    const data = value as CatalogInput | null;
    const paging = data?.paging;
    if (!data || Array.isArray(data) || !paging ||
        !pagingKeys.every(key => {
            const field = paging[key];
            return typeof field === 'number' && Number.isSafeInteger(field) && field >= 0;
        }) ||
        !Array.isArray(data.packages) ||
        !data.packages.every((item: unknown) => item !== null && typeof item === 'object' && !Array.isArray(item))) {
        throw new Error('Invalid repository page received. Please try again.');
    }
}

type RepositoryItemData = Omit<Partial<RepositoryItem>, 'manifest' | 'manifestBeta'> & {
    manifest?: Partial<PackageManifest>;
    manifestBeta?: Partial<PackageManifest>;
};

type CatalogEntryData = RepositoryItemData & {
    detailIcon?: string;
    descriptionUrl?: string;
    manifestURL?: string;
};

type CatalogPackage = CatalogEntryData & {
    id: string;
    manifest: Partial<PackageManifest> & {ipkUrl: string};
};

function validCustomPackage(value: unknown, catalogUrl: string): value is CatalogPackage {
    const item = value as Partial<CatalogPackage> | null;
    const manifest = item?.manifest;
    if (!item || Array.isArray(item) || typeof item !== 'object' ||
        typeof item.id !== 'string' || !item.id.trim() ||
        typeof manifest?.id !== 'string' || manifest.id !== item.id ||
        typeof manifest.version !== 'string' || !manifest.version.trim() ||
        typeof manifest.ipkUrl !== 'string' ||
        typeof manifest.ipkHash?.sha256 !== 'string' || !/^[\da-f]{64}$/i.test(manifest.ipkHash.sha256)) return false;
    try {
        const ipkUrl = new URL(manifest.ipkUrl, catalogUrl);
        return ipkUrl.protocol === 'https:' && !ipkUrl.username && !ipkUrl.password;
    } catch {
        return false;
    }
}

function validOptionalManifestDownload(manifest: Partial<PackageManifest> | undefined, catalogUrl: string, appId: string): boolean {
    if (!manifest || manifest.ipkUrl === undefined) return true;
    if (manifest.id !== undefined && manifest.id !== appId || typeof manifest.ipkUrl !== 'string' ||
        typeof manifest.ipkHash?.sha256 !== 'string' || !/^[\da-f]{64}$/i.test(manifest.ipkHash.sha256)) return false;
    try {
        const ipkUrl = new URL(manifest.ipkUrl, catalogUrl);
        return ipkUrl.protocol === 'https:' && !ipkUrl.username && !ipkUrl.password;
    } catch {
        return false;
    }
}

async function loadCustomPackage(value: unknown, catalogUrl: string): Promise<CatalogPackage | undefined> {
    const item = value as CatalogEntryData | null;
    if (!item || typeof item !== 'object' || Array.isArray(item) || typeof item.id !== 'string' || !item.id.trim()) return;
    let candidate = item;
    if (item.manifest === undefined) {
        const link = item.manifestUrl ?? item.manifestURL;
        if (typeof link !== 'string' || !link.trim()) return;
        try {
            const manifestUrl = new URL(link, catalogUrl);
            let responseUrl = manifestUrl;
            if (manifestUrl.protocol !== 'https:' || manifestUrl.username || manifestUrl.password) return;
            const manifest = await requestJson(manifestUrl.href, url => {
                responseUrl = new URL(url);
                if (responseUrl.protocol !== 'https:' || responseUrl.username || responseUrl.password) {
                    throw new Error('The package manifest must use HTTPS.');
                }
            }) as Partial<PackageManifest> | null;
            const external = {...item, manifest};
            if (!validCustomPackage(external, responseUrl.href)) return;
            candidate = {...external, manifest: {...external.manifest,
                ipkUrl: new URL(external.manifest.ipkUrl, responseUrl).href}};
        } catch {
            return;
        }
    }
    if (validCustomPackage(candidate, catalogUrl) &&
        validOptionalManifestDownload(candidate.manifestBeta, catalogUrl, candidate.id)) return candidate;
    return undefined;
}

async function validateCustomCatalog(value: unknown, catalogUrl: string): Promise<{packages: CatalogPackage[]; paging: Paging; skippedCount: number}> {
    const data = value as CatalogInput | unknown[] | null;
    const sourcePackages = Array.isArray(data) ? data : data?.packages;
    if (!Array.isArray(sourcePackages)) {
        throw new Error('Invalid custom repository catalog. Expected an array of packages.');
    }
    const packages: CatalogPackage[] = [];
    for (let offset = 0; offset < sourcePackages.length; offset += 8) {
        const batch = (sourcePackages as unknown[]).slice(offset, offset + 8);
        const resolved = await Promise.all(batch.map(item => loadCustomPackage(item, catalogUrl)));
        packages.push(...resolved.filter(item => item !== undefined));
    }
    const skippedCount = sourcePackages.length - packages.length;
    if (sourcePackages.length > 0 && packages.length === 0) {
        throw new Error('Invalid custom repository catalog. No packages have valid manifests, HTTPS IPK URLs, and SHA-256 hashes.');
    }
    if (data && !Array.isArray(data) && data.paging !== undefined) {
        const page = {...data, packages};
        validatePage(page);
        return {packages, paging: page.paging, skippedCount};
    }
    const count = packages.length;
    return {packages, paging: {page: 1, count, maxPage: count ? 1 : 0, itemsTotal: count}, skippedCount};
}

function resolveCustomPackage(item: CatalogPackage, catalogUrl: string): RepositoryItemData {
    const result: CatalogPackage = {...item};
    result.iconUri = typeof item.iconUri === 'string' && item.iconUri
        ? new URL(item.iconUri, catalogUrl).toString() : 'assets/icons/favicon.png';
    if (typeof item.detailIconUri === 'string') result.detailIconUri = new URL(item.detailIconUri, catalogUrl).toString();
    else if (typeof item.detailIcon === 'string') result.detailIconUri = new URL(item.detailIcon, catalogUrl).toString();
    const descriptionUrl = item.fullDescriptionUrl ?? item.descriptionUrl;
    if (typeof descriptionUrl === 'string') result.fullDescriptionUrl = new URL(descriptionUrl, catalogUrl).toString();
    const manifestUrl = item.manifestUrl ?? item.manifestURL;
    if (typeof manifestUrl === 'string') result.manifestUrl = new URL(manifestUrl, catalogUrl).toString();
    result.manifest = {...item.manifest, ipkUrl: new URL(item.manifest.ipkUrl, catalogUrl).toString()};
    if (item.manifestBeta) {
        result.manifestBeta = {...item.manifestBeta};
        if (typeof result.manifestBeta.ipkUrl === 'string') {
            result.manifestBeta.ipkUrl = new URL(result.manifestBeta.ipkUrl, catalogUrl).toString();
        }
    }
    return result;
}

@Injectable({
    providedIn: 'root'
})
export class AppsRepoService {

    constructor() {
    }

    async showApp(id: string): Promise<RepositoryItem | undefined> {
        const url = `${baseUrl}/apps/${id}/releases/latest.json`;
        return requestJson(url).then(data => new RepositoryItem(data as RepositoryItemData, url))
            .catch(() => undefined);
    }

    async showApps(...ids: string[]): Promise<Record<string, RepositoryItem>> {
        function assertFulfilled(item: PromiseSettledResult<RepositoryItem | undefined>): item is PromiseFulfilledResult<RepositoryItem> {
            return item.status === 'fulfilled';
        }

        return await Promise.allSettled(ids.map(id => this.showApp(id)))
            .then(list => list.filter(assertFulfilled).map(result => result.value).filter(v => v))
            .then((list: RepositoryItem[]) => keyBy(list, pkg => pkg.id));
    }

    allApps$(page = 0, catalogUrl?: string): Observable<RepositoryPage> {
        if (catalogUrl !== undefined) {
            const normalizedUrl = normalizeRepositoryUrl(catalogUrl);
            const url = page > 1 ? new URL(`apps/${page}.json`, normalizedUrl).toString() : normalizedUrl;
            return fromPromise(requestJson(url).then(async data => {
                const parsed = await validateCustomCatalog(data, url);
                return new RepositoryPage({paging: parsed.paging,
                    packages: parsed.packages.map(item => resolveCustomPackage(item, url)),
                    skippedCount: parsed.skippedCount}, url);
            }));
        }
        const suffix = page > 1 ? `apps/${page}.json` : 'apps.json';
        const url = `${baseUrl}/${suffix}`;
        return fromPromise(requestJson(url).then(data => {
            validatePage(data);
            return new RepositoryPage(data, url);
        }));
    }

    async checkRepository(catalogUrl: string): Promise<{count: number}> {
        const url = normalizeRepositoryUrl(catalogUrl);
        const parsed = await validateCustomCatalog(await requestJson(url), url);
        return {count: parsed.packages.length};
    }
}

export class PackageManifest {
    id: string = '';
    version: string = '';
    ipkUrl: string = '';
    ipkHash?: { sha256: string; };
    sourceUrl?: string;
    appDescription: string = '';
    rootRequired?: boolean | 'optional';

    constructor(data: Partial<PackageManifest>) {
        Object.assign(this, data);
    }

    hasUpdate(version?: string): boolean | null {
        const available = parsePackageVersion(this.version), installed = parsePackageVersion(version);
        if (!available || !installed) return null;
        const [v1, suffix1] = available, [v2, suffix2] = installed;
        if ((suffix1 || suffix2) && semverEq(v1, v2, true)) {
            const snum1 = Number(suffix1), snum2 = Number(suffix2);
            if (!isNaN(snum1) && !isNaN(snum2)) {
                return snum1 > snum2;
            }
            return suffix1.localeCompare(suffix2) > 0;
        }
        return semverGt(v1, v2);
    }
}

function parsePackageVersion(value: unknown): [version: string, suffix: string] | null {
    if (typeof value !== 'string') return null;
    // Dots inside valid prerelease/build metadata are not legacy fourth components.
    if (semver.valid(value)) return [value, ''];
    const parts = value.split('.');
    if (parts.length !== 4 || !parts[3]) return null;
    const base = parts.slice(0, 3).join('.');
    return semver.valid(base) ? [base, parts[3]] : null;
}

export class RepositoryItem {
    id: string = '';
    title: string = '';
    iconUri: string = '';
    detailIconUri?: string;
    manifest?: PackageManifest;
    manifestUrl?: string;
    manifestBeta?: PackageManifest;
    requirements?: PackageRequirements;
    shortDescription?: string;
    fullDescriptionUrl?: string;

    constructor(data: RepositoryItemData, url: string) {
        Object.assign(this, data);
        if (data.manifest) {
            this.manifest = new PackageManifest(data.manifest);
        }
        if (data.manifestBeta) {
            this.manifestBeta = new PackageManifest(data.manifestBeta);
        }
        if (data.requirements) {
            this.requirements = new PackageRequirements(data.requirements);
        }
        if (data.fullDescriptionUrl) {
            this.fullDescriptionUrl = new URL(data.fullDescriptionUrl, url).toString();
        }
    }

    checkIncompatibility(info?: Partial<DeviceInfo>, hbConf?: Partial<HomebrewChannelConfiguration>): IncompatibleReason[] | null {
        const result = info && this.requirements?.checkIncompatibility(info) || [];
        if (hbConf?.root === false && this.manifest?.rootRequired === true) {
            result.push('root');
        }
        return result.length > 0 ? result : null;
    }
}

export type IncompatibleReason = 'release' | 'soc' | 'root';

export class PackageRequirements {
    webosRelease?: string;
    deviceSoC?: string[];

    constructor(data: Partial<PackageRequirements>) {
        Object.assign(this, data);
    }

    checkIncompatibility(info: Partial<DeviceInfo>): IncompatibleReason[] | null {
        const result: IncompatibleReason [] = [];
        if (info.osVersion && this.webosRelease) {
            if (!semver.satisfies(info.osVersion, this.webosRelease, true)) {
                result.push('release');
            }
        }
        if (info.socName && this.deviceSoC) {
            const excludeSoCs = this.deviceSoC.filter(soc => soc.startsWith('!')).map(soc => soc.substring(1));
            const includeSoCs = this.deviceSoC.filter(soc => !soc.startsWith('!'));
            if (includeSoCs.length > 0 && !includeSoCs.includes(info.socName)) {
                result.push('soc');
            } else if (excludeSoCs.length > 0 && excludeSoCs.includes(info.socName)) {
                result.push('soc');
            }
        }
        return result.length > 0 ? result : null;
    }
}

export interface Paging {
    page: number;
    count: number;
    maxPage: number;
    itemsTotal: number;
}

export class RepositoryPage {
    paging: Paging;
    packages: RepositoryItem[];
    skippedCount: number = 0;

    constructor(data: Omit<Partial<RepositoryPage>, 'packages'> & {packages?: RepositoryItemData[]}, url: string) {
        this.paging = data.paging!;
        this.packages = data.packages?.map((item) => new RepositoryItem(item, url)) ?? [];
        this.skippedCount = data.skippedCount ?? 0;
    }
}
