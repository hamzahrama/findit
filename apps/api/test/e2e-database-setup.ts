import { getLocalE2eDatabaseUrl } from '../src/e2e-test-database.js';

process.env.DATABASE_URL = getLocalE2eDatabaseUrl(
  process.env.TEST_DATABASE_URL,
);
