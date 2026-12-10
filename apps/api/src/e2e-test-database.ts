export function getLocalE2eDatabaseUrl(
  testDatabaseUrl: string | undefined,
): string {
  if (!testDatabaseUrl) {
    throw new Error(
      'E2E tests require TEST_DATABASE_URL for a dedicated local findit_test or findit_testing database.',
    );
  }

  let databaseUrl: URL;
  try {
    databaseUrl = new URL(testDatabaseUrl);
  } catch {
    throw new Error('TEST_DATABASE_URL must be a valid PostgreSQL URL.');
  }

  const localHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
  const testDatabaseNames = new Set(['findit_test', 'findit_testing']);
  const databaseName = decodeURIComponent(databaseUrl.pathname.slice(1));

  if (
    !['postgres:', 'postgresql:'].includes(databaseUrl.protocol) ||
    !localHosts.has(databaseUrl.hostname) ||
    !testDatabaseNames.has(databaseName) ||
    databaseUrl.searchParams.size > 0 ||
    databaseUrl.hash !== ''
  ) {
    throw new Error(
      'E2E tests only run against localhost databases named findit_test or findit_testing without URL query parameters.',
    );
  }

  return testDatabaseUrl;
}
