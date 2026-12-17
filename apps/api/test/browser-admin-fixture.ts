import { config } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { getLocalE2eDatabaseUrl } from '../src/e2e-test-database.js';

config({ path: '.env.test' });
const url = getLocalE2eDatabaseUrl(process.env.TEST_DATABASE_URL);
const email = process.argv[2];
if (!email) throw new Error('Admin fixture requires email.');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
try {
  const user = await prisma.user.update({ where: { email }, data: { role: 'ADMIN' }, select: { id: true, role: true } });
  if (user.role !== 'ADMIN') throw new Error('Admin fixture role update failed.');
  process.stdout.write(user.id);
} finally {
  await prisma.$disconnect();
}
