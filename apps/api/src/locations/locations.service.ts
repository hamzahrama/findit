import {
    BadRequestException,
    Injectable,
    NotFoundException,
    ServiceUnavailableException,
} from '@nestjs/common';

export interface GeocodingResult {
    address: string;
    latitude: number;
    longitude: number;
}

interface CacheEntry {
    expiresAt: number;
    value: unknown;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_LIMIT = 500;
const MIN_REQUEST_INTERVAL_MS = 1100;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function toGeocodingResult(value: unknown): GeocodingResult | null {
    if (!isRecord(value) || typeof value.display_name !== 'string') {
        return null;
    }

    const latitude = Number(value.lat);
    const longitude = Number(value.lon);
    if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
    ) {
        return null;
    }

    return {
        address: value.display_name,
        latitude,
        longitude,
    };
}

@Injectable()
export class LocationsService {
    private readonly cache = new Map<string, CacheEntry>();
    private requestQueue: Promise<void> = Promise.resolve();
    private lastRequestAt = 0;

    private get baseUrl(): string {
        const value =
            process.env.NOMINATIM_BASE_URL ??
            'https://nominatim.openstreetmap.org';
        return value.replace(/\/+$/, '');
    }

    private get userAgent(): string {
        return (
            process.env.NOMINATIM_USER_AGENT ??
            'FindIt/1.0 (+https://github.com/hamzahrama/findit)'
        );
    }

    private readCache(key: string): unknown {
        const entry = this.cache.get(key);
        if (!entry) return undefined;
        if (entry.expiresAt <= Date.now()) {
            this.cache.delete(key);
            return undefined;
        }
        return entry.value;
    }

    private writeCache(key: string, value: unknown) {
        if (this.cache.size >= CACHE_LIMIT) {
            const oldestKey = this.cache.keys().next().value;
            if (oldestKey !== undefined) this.cache.delete(oldestKey);
        }
        this.cache.set(key, {
            expiresAt: Date.now() + CACHE_TTL_MS,
            value,
        });
    }

    private async fetchJson(cacheKey: string, url: URL): Promise<unknown> {
        const cached = this.readCache(cacheKey);
        if (cached !== undefined) return cached;

        const previousRequest = this.requestQueue;
        let release!: () => void;
        this.requestQueue = new Promise<void>((resolve) => {
            release = resolve;
        });
        await previousRequest;

        try {
            const queuedCache = this.readCache(cacheKey);
            if (queuedCache !== undefined) return queuedCache;

            const delay = Math.max(
                0,
                MIN_REQUEST_INTERVAL_MS - (Date.now() - this.lastRequestAt),
            );
            if (delay > 0) {
                await new Promise((resolve) => setTimeout(resolve, delay));
            }

            this.lastRequestAt = Date.now();
            let response: Response;
            try {
                response = await fetch(url, {
                    headers: {
                        Accept: 'application/json',
                        'User-Agent': this.userAgent,
                    },
                    signal: AbortSignal.timeout(10_000),
                });
            } catch {
                throw new ServiceUnavailableException(
                    'Location provider is temporarily unavailable',
                );
            }

            if (!response.ok) {
                throw new ServiceUnavailableException(
                    'Location provider is temporarily unavailable',
                );
            }

            let value: unknown;
            try {
                value = await response.json();
            } catch {
                throw new ServiceUnavailableException(
                    'Location provider returned an invalid response',
                );
            }

            this.writeCache(cacheKey, value);
            return value;
        } finally {
            release();
        }
    }

    async search(query: string): Promise<GeocodingResult[]> {
        const normalizedQuery = query.trim().replace(/\s+/g, ' ');
        if (normalizedQuery.length < 2) {
            throw new BadRequestException(
                'Enter at least two characters to search',
            );
        }

        const url = new URL(`${this.baseUrl}/search`);
        url.searchParams.set('format', 'jsonv2');
        url.searchParams.set('addressdetails', '0');
        url.searchParams.set('limit', '5');
        url.searchParams.set('q', normalizedQuery);

        const value = await this.fetchJson(
            `search:${normalizedQuery.toLocaleLowerCase()}`,
            url,
        );
        if (!Array.isArray(value)) {
            throw new ServiceUnavailableException(
                'Location provider returned an invalid response',
            );
        }

        return value
            .map(toGeocodingResult)
            .filter((result): result is GeocodingResult => result !== null)
            .slice(0, 5);
    }

    async reverse(latitude: number, longitude: number) {
        if (
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude) ||
            latitude < -90 ||
            latitude > 90 ||
            longitude < -180 ||
            longitude > 180
        ) {
            throw new BadRequestException('Coordinates are invalid');
        }

        const url = new URL(`${this.baseUrl}/reverse`);
        url.searchParams.set('format', 'jsonv2');
        url.searchParams.set('addressdetails', '0');
        url.searchParams.set('zoom', '18');
        url.searchParams.set('lat', String(latitude));
        url.searchParams.set('lon', String(longitude));

        const value = await this.fetchJson(
            `reverse:${latitude.toFixed(5)}:${longitude.toFixed(5)}`,
            url,
        );
        const result = toGeocodingResult(value);
        if (!result) {
            throw new NotFoundException('No address found for these coordinates');
        }

        return {
            address: result.address,
            latitude,
            longitude,
        };
    }
}
