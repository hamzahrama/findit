import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  createReport,
  refreshAccessToken,
  setAccessToken,
} from '../lib/api.ts';
import { notificationHref } from '../lib/notification-routing.ts';
import { getReportEmptyState } from '../lib/report-empty-state.ts';
import {
  createSelectedLocation,
  geolocationErrorMessage,
  getCurrentDeviceCoordinates,
} from '../lib/location-picker.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  setAccessToken(null);
});

describe('notification navigation', () => {
  it('opens the conversation only for new-message notifications', () => {
    const notification = {
      data: { claimId: 'claim/with spaces' },
    };

    assert.equal(
      notificationHref({ ...notification, type: 'NEW_MESSAGE' }),
      '/claims/claim%2Fwith%20spaces/messages',
    );
    assert.equal(
      notificationHref({ ...notification, type: 'NEW_CLAIM' }),
      '/claims/claim%2Fwith%20spaces',
    );
  });

  it('opens claim details for decisions and handover updates', () => {
    for (const type of [
      'CLAIM_APPROVED',
      'CLAIM_REJECTED',
      'HANDOVER_UPDATE',
    ]) {
      assert.equal(
        notificationHref({ type, data: { claimId: 'claim-1' } }),
        '/claims/claim-1',
      );
    }
  });

  it('keeps malformed or unsupported notifications in the notification center', () => {
    assert.equal(notificationHref({ type: 'NEW_MESSAGE', data: null }), '/notifications');
    assert.equal(
      notificationHref({ type: 'UNKNOWN', data: { claimId: 'claim-1' } }),
      '/notifications',
    );
  });
});

describe('report empty state', () => {
  it('distinguishes no public reports from filters with no results', () => {
    assert.equal(getReportEmptyState(false).title, 'Belum ada laporan');
    assert.equal(
      getReportEmptyState(true).title,
      'Tidak ada laporan yang cocok',
    );
  });
});

describe('interactive report location', () => {
  it('keeps the selected address and valid coordinates as one value', () => {
    assert.deepEqual(
      createSelectedLocation('  Central Library  ', -6.2, 106.8),
      {
        address: 'Central Library',
        latitude: -6.2,
        longitude: 106.8,
      },
    );
    assert.equal(createSelectedLocation('Invalid', 91, 106.8), null);
    assert.equal(createSelectedLocation('x'.repeat(201), 0, 0), null);
  });

  it('requests device coordinates only when invoked and reports permission errors', async () => {
    let options;
    const geolocation = {
      getCurrentPosition(success, _failure, requestOptions) {
        options = requestOptions;
        success({ coords: { latitude: -6.2, longitude: 106.8 } });
      },
    };

    assert.deepEqual(await getCurrentDeviceCoordinates(geolocation), {
      latitude: -6.2,
      longitude: 106.8,
      accuracy: null,
    });
    assert.equal(options.enableHighAccuracy, true);
    assert.match(
      geolocationErrorMessage({ code: 1 }),
      /Izin lokasi ditolak/,
    );
    assert.match(
      geolocationErrorMessage({ code: 3 }),
      /melewati batas waktu/,
    );
    assert.match(
      geolocationErrorMessage({ code: 2 }),
      /tidak tersedia/,
    );
    await assert.rejects(
      getCurrentDeviceCoordinates({
        getCurrentPosition(_success, failure) {
          failure({ code: 1 });
        },
      }),
      { code: 1 },
    );
  });

  it('sends the selected address and coordinate pair with a new report', async () => {
    let requestBody;
    setAccessToken('test-access-token');
    globalThis.fetch = async (_input, init) => {
      requestBody = JSON.parse(init.body);
      return new Response(JSON.stringify({ id: 'report-1' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    await createReport({
      type: 'LOST',
      title: 'Lost wallet',
      description: 'A wallet was lost near the library.',
      category: 'Wallet',
      location: 'Central Library',
      latitude: -6.2,
      longitude: 106.8,
      eventDate: '2026-12-01',
    });

    assert.equal(requestBody.location, 'Central Library');
    assert.equal(requestBody.latitude, -6.2);
    assert.equal(requestBody.longitude, 106.8);
  });
});

describe('session refresh', () => {
  it('uses a bounded request and surfaces network errors for the auth UI', async () => {
    let requestSignal;
    globalThis.fetch = async (_input, init) => {
      requestSignal = init?.signal ?? undefined;
      throw new Error('Network unavailable');
    };

    await assert.rejects(refreshAccessToken(), /Network unavailable/);
    assert.ok(requestSignal instanceof AbortSignal);
  });

  it(
    'aborts a session refresh that never settles',
    { timeout: 15_000 },
    async () => {
      globalThis.fetch = async (_input, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener(
            'abort',
            () => reject(init.signal.reason),
            { once: true },
          );
        });

      await assert.rejects(
        refreshAccessToken(),
        (error) => error.name === 'TimeoutError',
      );
    },
  );

  it('releases the shared refresh request after a failed attempt', async () => {
    let attempts = 0;
    globalThis.fetch = async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('Network unavailable');
      return new Response(JSON.stringify({ accessToken: 'fresh-token' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    await assert.rejects(refreshAccessToken(), /Network unavailable/);
    assert.equal(await refreshAccessToken(), true);
  });
});
