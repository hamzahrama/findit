import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  refreshAccessToken,
  setAccessToken,
} from '../lib/api.ts';
import { notificationHref } from '../lib/notification-routing.ts';
import { getReportEmptyState } from '../lib/report-empty-state.ts';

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
