import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createSelectedLocation,
  geolocationErrorMessage,
  getCurrentDeviceCoordinates,
  isLowAccuracy,
} from '../lib/location-picker.ts';
import { reverseGeocodeLocation } from '../lib/api.ts';

describe('geolocation accuracy and error handling', () => {
  it('requests high-accuracy fresh coordinates and returns accuracy', async () => {
    let capturedOptions;
    const coords = await getCurrentDeviceCoordinates({
      getCurrentPosition(success, _error, options) {
        capturedOptions = options;
        success({
          coords: {
            latitude: -6.208763,
            longitude: 106.845599,
            accuracy: 12.4,
          },
        });
      },
    });

    assert.deepEqual(capturedOptions, {
      enableHighAccuracy: true,
      timeout: 20_000,
      maximumAge: 0,
    });
    assert.deepEqual(coords, {
      latitude: -6.208763,
      longitude: 106.845599,
      accuracy: 12,
    });
    assert.equal(isLowAccuracy(coords.accuracy), false);
  });

  it('keeps low-accuracy coordinates and flags them as low accuracy', async () => {
    const coords = await getCurrentDeviceCoordinates({
      getCurrentPosition(success) {
        success({
          coords: {
            latitude: -6.21,
            longitude: 106.85,
            accuracy: 250,
          },
        });
      },
    });

    assert.equal(coords.latitude, -6.21);
    assert.equal(coords.longitude, 106.85);
    assert.equal(coords.accuracy, 250);
    assert.equal(isLowAccuracy(coords.accuracy), true);
  });

  it('handles timeout, permission denied, and unavailable errors', async () => {
    await assert.rejects(
      () =>
        getCurrentDeviceCoordinates({
          getCurrentPosition(_success, error) {
            error({ code: 3, message: 'Timeout' });
          },
        }),
      (err) => {
        assert.match(geolocationErrorMessage(err), /batas waktu/i);
        return true;
      },
    );

    await assert.rejects(
      () =>
        getCurrentDeviceCoordinates({
          getCurrentPosition(_success, error) {
            error({ code: 1, message: 'Permission denied' });
          },
        }),
      (err) => {
        assert.match(geolocationErrorMessage(err), /Izin lokasi ditolak/i);
        return true;
      },
    );

    await assert.rejects(
      () =>
        getCurrentDeviceCoordinates({
          getCurrentPosition(_success, error) {
            error({ code: 2, message: 'Position unavailable' });
          },
        }),
      (err) => {
        assert.match(geolocationErrorMessage(err), /tidak tersedia/i);
        return true;
      },
    );
  });

  it('succeeds on retry after an initial failure', async () => {
    let attempts = 0;
    const mockGeo = {
      getCurrentPosition(success, error) {
        attempts += 1;
        if (attempts === 1) {
          error({ code: 3, message: 'Timeout' });
          return;
        }
        success({
          coords: {
            latitude: -6.175392,
            longitude: 106.827153,
            accuracy: 18,
          },
        });
      },
    };

    await assert.rejects(() => getCurrentDeviceCoordinates(mockGeo));
    const retryCoords = await getCurrentDeviceCoordinates(mockGeo);

    assert.equal(attempts, 2);
    assert.deepEqual(retryCoords, {
      latitude: -6.175392,
      longitude: 106.827153,
      accuracy: 18,
    });
  });

  it('preserves latitude and longitude order without swapping', () => {
    const selected = createSelectedLocation(
      'Monas, Jakarta',
      -6.175392,
      106.827153,
    );
    assert.deepEqual(selected, {
      address: 'Monas, Jakarta',
      latitude: -6.175392,
      longitude: 106.827153,
    });
  });

  it('sends the exact latitude and longitude to reverse geocoding', async () => {
    const originalFetch = globalThis.fetch;
    let requestedUrl = '';

    globalThis.fetch = async (input) => {
      requestedUrl = String(input);
      return new Response(
        JSON.stringify({
          address: 'Jl. Medan Merdeka Barat, Jakarta',
          latitude: -6.175392,
          longitude: 106.827153,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    try {
      const result = await reverseGeocodeLocation(-6.175392, 106.827153);
      assert.match(requestedUrl, /latitude=-6\.175392/);
      assert.match(requestedUrl, /longitude=106\.827153/);
      assert.equal(result.address, 'Jl. Medan Merdeka Barat, Jakarta');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
