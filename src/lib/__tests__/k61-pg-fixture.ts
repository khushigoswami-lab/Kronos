import { PrismaClient } from '@prisma/client';

/** Each suite clones an empty, quiescent, migrated scratch fixture. */
export function createK61PgFixture(suite: 'stats' | 'guards' | 'locks' | 'layout' | 'conversion') {
  const source = new URL(process.env.K61_DB_URL!);
  if (!['postgres:', 'postgresql:'].includes(source.protocol)
    || source.hostname !== '127.0.0.1' || !/^\/k61_[a-z0-9_]+$/.test(source.pathname)
    || !['k61', 'k61_t2_runtime'].includes(source.username) || source.password) {
    throw new Error('K61 owned loopback, trust-authenticated scratch fixture required');
  }
  const template = source.pathname.slice(1);
  const database = `${template}_f2_${suite}`;
  if (database.length > 63) throw new Error('K61 fixture database name exceeds PostgreSQL limit');
  const connection = (username: string, name: string) => {
    const parsed = new URL(source);
    parsed.username = username;
    parsed.pathname = `/${name}`;
    return new PrismaClient({ datasources: { db: { url: parsed.toString() } } });
  };
  const control = connection('k61', 'postgres');
  const owner = connection('k61', database);
  const runtime = connection('k61_t2_runtime', database);
  let created = false;
  return {
    owner,
    runtime,
    async setup() {
      // Fixed per-file names make missing teardown fail on the next invocation.
      // All identifiers derive from the strict validation above and a literal suite.
      await control.$executeRawUnsafe(`CREATE DATABASE "${database}" TEMPLATE "${template}"`);
      created = true;
      await control.$transaction(async tx => {
        // Roles are cluster-wide; all suites lock in the same control database.
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(610061)::text`;
        await tx.$executeRawUnsafe(`DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'k61_t2_runtime') THEN
            CREATE ROLE k61_t2_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
          END IF;
        END $$`);
      });
      await owner.$executeRawUnsafe('GRANT USAGE ON SCHEMA public TO k61_t2_runtime');
      await owner.$executeRawUnsafe('GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA public TO k61_t2_runtime');
    },
    async cleanup() {
      try {
        await runtime.$disconnect();
        await owner.$disconnect();
        if (created) {
          // Removes this file's singleton, history, users and chapters together;
          // the template singleton and history are never touched by any suite.
          await control.$executeRawUnsafe(`DROP DATABASE "${database}"`);
          created = false;
        }
      } finally {
        await control.$disconnect();
      }
    },
  };
}
