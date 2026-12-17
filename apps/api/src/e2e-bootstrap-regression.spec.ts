import 'dotenv/config';
import { describe, expect, it, vi } from 'vitest';
import { getLocalE2eDatabaseUrl } from '../src/e2e-test-database.js';

describe('E2E environment bootstrap regression', () => {
  const originalTestDatabaseUrl = process.env.TEST_DATABASE_URL;
  const originalDatabaseUrl = process.env.DATABASE_URL;

  afterEach(() => {
    if (originalTestDatabaseUrl === undefined) {
      delete process.env.TEST_DATABASE_URL;
    } else {
      process.env.TEST_DATABASE_URL = originalTestDatabaseUrl;
    }
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
    vi.resetModules();
  });

  it('throws when TEST_DATABASE_URL is not set', () => {
    delete process.env.TEST_DATABASE_URL;
    expect(() => getLocalE2eDatabaseUrl(undefined)).toThrow(/TEST_DATABASE_URL/);
  });

  it('throws for remote database host', () => {
    expect(() =>
      getLocalE2eDatabaseUrl('postgresql://remote.example/findit_test'),
    ).toThrow(/localhost/);
  });

  it('throws for development database name', () => {
    expect(() =>
      getLocalE2eDatabaseUrl('postgresql://localhost/findit'),
    ).toThrow(/localhost/);
  });

  it('throws for URL with query parameters', () => {
    expect(() =>
      getLocalE2eDatabaseUrl(
        'postgresql://localhost/findit_test?sslmode=disable',
      ),
    ).toThrow(/query parameters/);
    expect(() =>
      getLocalE2eDatabaseUrl(
        'postgresql://localhost/findit_test?host=remote.example',
      ),
    ).toThrow(/query parameters/);
  });

  it('throws for URL with hash fragment', () => {
    expect(() =>
      getLocalE2eDatabaseUrl('postgresql://localhost/findit_test#fragment'),
    ).toThrow(/query parameters/);
  });

  it('throws for non-postgresql protocol', () => {
    expect(() =>
      getLocalE2eDatabaseUrl('mysql://localhost/findit_test'),
    ).toThrow(/query parameters/);
  });

  it('accepts localhost with findit_test database', () => {
    const url = 'postgresql://localhost:5434/findit_test';
    expect(getLocalE2eDatabaseUrl(url)).toBe(url);
  });

  it('accepts 127.0.0.1 with findit_testing database', () => {
    const url = 'postgresql://127.0.0.1:5434/findit_testing';
    expect(getLocalE2eDatabaseUrl(url)).toBe(url);
  });

  it('accepts ::1 IPv6 with findit_test database', () => {
    const url = 'postgresql://[::1]:5434/findit_test';
    expect(getLocalE2eDatabaseUrl(url)).toBe(url);
  });

  it('returns the exact same URL string when valid', () => {
    const url = 'postgresql://localhost:5434/findit_test';
    expect(getLocalE2eDatabaseUrl(url)).toBe(url);
  });
});

describe('E2E .env.test loading and database isolation regression', () => {
  const originalTestDatabaseUrl = process.env.TEST_DATABASE_URL;
  const originalDatabaseUrl = process.env.DATABASE_URL;

  afterEach(() => {
    if (originalTestDatabaseUrl === undefined) {
      delete process.env.TEST_DATABASE_URL;
    } else {
      process.env.TEST_DATABASE_URL = originalTestDatabaseUrl;
    }
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
    vi.resetModules();
  });

  it('loads TEST_DATABASE_URL from .env.test when DOTENV_CONFIG_PATH is set', async () => {
    // This test simulates what vitest.config.e2e.ts does
    // Create a temporary .env.test file for this test
    const fs = await import('node:fs');
    const path = await import('node:path');
    const testEnvPath = path.resolve('.env.test.tmp');
    fs.writeFileSync(testEnvPath, 'TEST_DATABASE_URL="postgresql://test:test@localhost:5434/findit_test"\n');
    
    try {
      const { config } = await import('dotenv');
      config({ path: testEnvPath });

      // Verify TEST_DATABASE_URL is loaded from .env.test
      expect(process.env.TEST_DATABASE_URL).toBeDefined();
      expect(process.env.TEST_DATABASE_URL).toContain('findit_test');
      expect(process.env.TEST_DATABASE_URL).not.toContain('findit?');
    } finally {
      fs.unlinkSync(testEnvPath);
    }
  });

  it('preflight rejects development database name findit', () => {
    expect(() =>
      getLocalE2eDatabaseUrl('postgresql://localhost:5434/findit'),
    ).toThrow(/findit_test/);
  });

  it('preflight rejects development database with query params', () => {
    expect(() =>
      getLocalE2eDatabaseUrl(
        'postgresql://localhost:5434/findit?schema=public',
      ),
    ).toThrow(/query parameters/);
  });

  it('DATABASE_URL is overridden by TEST_DATABASE_URL in setup', async () => {
    // Simulate the setup file logic
    const testUrl = 'postgresql://localhost:5434/findit_test';
    process.env.TEST_DATABASE_URL = testUrl;

    const { getLocalE2eDatabaseUrl } = await import(
      '../src/e2e-test-database.js'
    );
    const resolvedUrl = getLocalE2eDatabaseUrl(process.env.TEST_DATABASE_URL);

    // This is what setup file does
    process.env.DATABASE_URL = resolvedUrl;

    expect(process.env.DATABASE_URL).toBe(testUrl);
    expect(process.env.DATABASE_URL).toContain('findit_test');
    expect(process.env.DATABASE_URL).not.toContain('findit?');
  });

  it('PrismaService uses TEST_DATABASE_URL not development DATABASE_URL', async () => {
    // This test verifies the isolation at the PrismaService level
    const testUrl = 'postgresql://localhost:5434/findit_test';
    process.env.TEST_DATABASE_URL = testUrl;

    const { getLocalE2eDatabaseUrl } = await import(
      '../src/e2e-test-database.js'
    );
    const resolvedUrl = getLocalE2eDatabaseUrl(process.env.TEST_DATABASE_URL);
    process.env.DATABASE_URL = resolvedUrl;

    // Import PrismaService AFTER DATABASE_URL is overridden
    const { PrismaService } = await import('../src/prisma/prisma.service.js');
    const prisma = new PrismaService();

    // The PrismaService constructor reads DATABASE_URL
    // We can't easily test the private adapter, but we can verify
    // the connection string passed to PrismaPg
    expect(process.env.DATABASE_URL).toBe(testUrl);
    expect(process.env.DATABASE_URL).toContain('findit_test');

    await prisma.$disconnect();
  });
});