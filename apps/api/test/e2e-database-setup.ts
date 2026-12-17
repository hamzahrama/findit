import { getLocalE2eDatabaseUrl } from '../src/e2e-test-database.js';

const testDatabaseUrl = getLocalE2eDatabaseUrl(process.env.TEST_DATABASE_URL);
process.env.DATABASE_URL = testDatabaseUrl;
