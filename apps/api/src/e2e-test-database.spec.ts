import { describe, expect, it } from 'vitest';
import { getLocalE2eDatabaseUrl } from './e2e-test-database.js';

describe('E2E database selection', () => {
  it('requires an explicit local test database with a dedicated name', () => {
    expect(() => getLocalE2eDatabaseUrl(undefined)).toThrow(
      /TEST_DATABASE_URL/,
    );
    expect(() =>
      getLocalE2eDatabaseUrl('postgresql://remote.example/findit_test'),
    ).toThrow(/localhost/);
    expect(() =>
      getLocalE2eDatabaseUrl('postgresql://localhost/findit'),
    ).toThrow(/localhost/);
  });

  it('rejects URL parameters that could override the local connection host', () => {
    expect(() =>
      getLocalE2eDatabaseUrl(
        'postgresql://localhost/findit_test?host=remote.example',
      ),
    ).toThrow(/query parameters/);
    expect(() =>
      getLocalE2eDatabaseUrl(
        'postgresql://localhost/findit_test?hostaddr=192.0.2.1',
      ),
    ).toThrow(/query parameters/);
  });

  it('accepts a local dedicated test database URL', () => {
    expect(
      getLocalE2eDatabaseUrl(
        'postgresql://localhost:5432/findit_test',
      ),
    ).toBe('postgresql://localhost:5432/findit_test');
  });
});
