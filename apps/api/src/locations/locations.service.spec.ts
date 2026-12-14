import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocationsService } from './locations.service.js';

describe('LocationsService', () => {
    const previousBaseUrl = process.env.NOMINATIM_BASE_URL;
    const previousUserAgent = process.env.NOMINATIM_USER_AGENT;
    let service: LocationsService;
    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        process.env.NOMINATIM_BASE_URL = 'https://nominatim.example.test';
        process.env.NOMINATIM_USER_AGENT = 'FindIt tests';
        fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        service = new LocationsService();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        if (previousBaseUrl === undefined) {
            delete process.env.NOMINATIM_BASE_URL;
        } else {
            process.env.NOMINATIM_BASE_URL = previousBaseUrl;
        }
        if (previousUserAgent === undefined) {
            delete process.env.NOMINATIM_USER_AGENT;
        } else {
            process.env.NOMINATIM_USER_AGENT = previousUserAgent;
        }
    });

    it('uses the verified search endpoint and returns only valid results', async () => {
        fetchMock.mockResolvedValue(
            new Response(
                JSON.stringify([
                    {
                        display_name: 'Perpustakaan Kota',
                        lat: '-6.2',
                        lon: '106.8',
                    },
                    {
                        display_name: 'Invalid place',
                        lat: '91',
                        lon: '106.8',
                    },
                ]),
                { status: 200 },
            ),
        );

        await expect(service.search(' Perpustakaan Kota ')).resolves.toEqual([
            {
                address: 'Perpustakaan Kota',
                latitude: -6.2,
                longitude: 106.8,
            },
        ]);

        const [url, options] = fetchMock.mock.calls[0];
        expect(new URL(url).pathname).toBe('/search');
        expect(new URL(url).searchParams.get('q')).toBe('Perpustakaan Kota');
        expect(options.headers['User-Agent']).toBe('FindIt tests');
    });

    it('caches repeated normalized searches', async () => {
        fetchMock.mockResolvedValue(
            new Response(JSON.stringify([]), { status: 200 }),
        );

        await service.search('Central Park');
        await service.search('  central   park  ');

        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('uses the verified reverse endpoint and returns the selected coordinate', async () => {
        fetchMock.mockResolvedValue(
            new Response(
                JSON.stringify({
                    display_name: 'Selected address',
                    lat: '-6.19',
                    lon: '106.81',
                }),
                { status: 200 },
            ),
        );

        await expect(service.reverse(-6.2, 106.8)).resolves.toEqual({
            address: 'Selected address',
            latitude: -6.2,
            longitude: 106.8,
        });

        const [url] = fetchMock.mock.calls[0];
        expect(new URL(url).pathname).toBe('/reverse');
        expect(new URL(url).searchParams.get('lat')).toBe('-6.2');
        expect(new URL(url).searchParams.get('lon')).toBe('106.8');
    });

    it('rejects short search terms and invalid reverse coordinates', async () => {
        await expect(service.search('  ')).rejects.toBeInstanceOf(
            BadRequestException,
        );
        await expect(service.reverse(91, 0)).rejects.toBeInstanceOf(
            BadRequestException,
        );
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('surfaces provider failures as a service-unavailable error', async () => {
        fetchMock.mockResolvedValue(new Response('', { status: 503 }));

        await expect(service.search('Museum')).rejects.toBeInstanceOf(
            ServiceUnavailableException,
        );
    });
});
