import { describe, expect, it } from 'vitest';
import {
  getAllowedOrigins,
  validateProductionEnvironment,
} from './security-config.js';

describe('security configuration', () => {
  it('parses and normalizes the configured origin allowlist', () => {
    expect(
      getAllowedOrigins(' https://app.example.com, https://admin.example.com '),
    ).toEqual(['https://app.example.com', 'https://admin.example.com']);
  });

  it('requires strong, distinct production secrets and storage settings', () => {
    expect(() =>
      validateProductionEnvironment({
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'access-secret-that-is-long-enough-123456',
        JWT_REFRESH_SECRET: 'refresh-secret-that-is-long-enough-123456',
        DATABASE_URL: 'postgresql://[REDACTED]',
        SUPABASE_URL: 'https://example.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'service-role-key-that-is-present',
        WEB_ORIGIN: 'https://app.example.com',
        SUPABASE_STORAGE_BUCKET: 'report-images',
      }),
    ).not.toThrow();

    expect(() =>
      validateProductionEnvironment({
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'same-secret-that-is-long-enough-123456',
        JWT_REFRESH_SECRET: 'same-secret-that-is-long-enough-123456',
        DATABASE_URL: 'postgresql://[REDACTED]',
        SUPABASE_URL: 'https://example.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'present',
        WEB_ORIGIN: 'https://app.example.com',
        SUPABASE_STORAGE_BUCKET: 'report-images',
      }),
    ).toThrow(/must differ/);
  });
});
