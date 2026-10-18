/** Target policy and read-only database attestation. Never echoes connection details. */
import { createHash } from 'node:crypto';
// Production evidence: scripts/deploy-zero-downtime.sh:203-204,300;
// docker-compose.yml:62; .gitlab-ci.yml:18-19,408-409. See NOTES.md.
const productionMarkers = ['bni_tlr', 'kronos.letsdoitsmartly.com', 'bni.letsdoitsmartly.com', '192.168.10.61'];
const normalizeHost = host => {
  const normalized = host.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  const mapped = normalized.match(/^(?:::|0:0:0:0:0:)ffff:(.+)$/);
  if (!mapped) return normalized;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(mapped[1])) return mapped[1];
  const hex = mapped[1].match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (!hex) return normalized;
  const high = parseInt(hex[1], 16), low = parseInt(hex[2], 16);
  return [high >> 8, high & 255, low >> 8, low & 255].join('.');
};
const hasProductionMarker = (...values) => values.some(value => productionMarkers.some(marker => String(value ?? '').toLowerCase().includes(marker)));

/** Remove the shared option before either tool's existing argument parser. */
export function parseDbTargetFlags(argv, environmentHost) {
  const remaining = [];
  let expectHost = environmentHost;
  let expectDbIdentity;
  let identityOnly = false;
  const seen = new Set();
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (key === '--identity') {
      if (identityOnly) throw Error('Duplicate --identity.');
      identityOnly = true;
      continue;
    }
    if (!['--expect-host', '--expect-db-identity'].includes(key)) { remaining.push(key); continue; }
    const value = argv[++i];
    if (seen.has(key) || !value || value.startsWith('--')) throw Error(`One ${key} value is required.`);
    seen.add(key);
    if (key === '--expect-host') expectHost = value;
    else {
      if (!/^[a-f0-9]{64}$/.test(value)) throw Error('--expect-db-identity requires a lowercase SHA-256 hash.');
      expectDbIdentity = value;
    }
  }
  if (identityOnly && remaining.length) throw Error('--identity cannot be combined with chapter or operation arguments.');
  return { argv: remaining, expectHost, expectDbIdentity, identityOnly };
}

/** First database work after connecting; no application data or write queries. */
export async function readDbIdentity(db) {
  try {
    const rows = await db.$queryRawUnsafe('SELECT current_database() AS database, inet_server_addr()::text AS address, inet_server_port()::text AS port');
    const row = rows[0];
    if (rows.length !== 1 || !row || typeof row.database !== 'string' || !row.database
        || (row.address !== null && typeof row.address !== 'string')
        || (row.port !== null && typeof row.port !== 'string')) throw Error();
    let systemIdentifier = null;
    let systemUnavailable = 'system_identifier (unavailable)';
    try {
      const control = await db.$queryRawUnsafe('SELECT system_identifier::text AS system_identifier FROM pg_control_system()');
      if (control.length !== 1 || !/^[0-9]+$/.test(control[0]?.system_identifier ?? '')) throw Error();
      systemIdentifier = control[0].system_identifier;
    } catch (error) {
      if (error?.code !== '42501' && error?.meta?.code !== '42501') throw error;
      systemUnavailable = 'system_identifier (permission denied)';
    }
    const fields = { current_database: row.database, inet_server_addr: row.address, inet_server_port: row.port, system_identifier: systemIdentifier };
    return {
      dbIdentity: createHash('sha256').update(JSON.stringify(fields)).digest('hex'),
      database: row.database,
      availableFields: Object.keys(fields).filter(key => fields[key] !== null),
      unavailableFields: Object.keys(fields).filter(key => fields[key] === null).map(key => key === 'system_identifier' ? systemUnavailable : `${key} (unavailable)`),
      productionTarget: hasProductionMarker(normalizeHost(row.address ?? ''), row.database),
    };
  } catch { throw Error('Database identity query failed; no target attested.'); }
}

export function assertDbIdentity(actual, expected, mode) {
  if (mode === 'identity') return;
  if (!/^[a-f0-9]{64}$/.test(expected ?? '')) throw Error('Operation requires --expect-db-identity <hash> recorded on STAGING with --identity.');
  if (actual.dbIdentity !== expected) throw Error('Expected database identity does not match the connected database; refused.');
  if (['apply', 'undo', 'rollback'].includes(mode) && actual.productionTarget) throw Error('Production marker in connected database identity; APPLY/UNDO refused.');
}

/** Public output never includes raw server address, port, username or DSN. */
export function dbIdentitySummary({ dbIdentity, database, availableFields, unavailableFields }) {
  return { dbIdentity, database, availableFields, unavailableFields };
}

export function guardDbTarget(connectionString, flags) {
  let host;
  let database;
  try {
    const url = new URL(connectionString);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname
        || !url.pathname || url.pathname === '/') throw Error();
    host = normalizeHost(url.hostname);
    database = decodeURIComponent(url.pathname.slice(1));
    // Prisma's socket-host query parameter can redirect a connection away from
    // the displayed hostname. Refuse it rather than attest to the wrong target.
    if ([...url.searchParams.keys()].some(key => key.toLowerCase() === 'host')
        || !/^[a-z0-9.\-_[\]:]+$/i.test(host) || !database || database.includes('/')) throw Error();
  } catch {
    return { allow: false, reason: 'Invalid PostgreSQL target; use an explicit host/database without a host query override.' };
  }
  const target = { host, database };
  if (['identity', 'report', 'dry-run'].includes(flags.mode)) return { allow: true, reason: 'Read-only target identified.', ...target };
  if (!['apply', 'undo', 'rollback'].includes(flags.mode)) return { allow: false, reason: 'Unknown database operation; refused.', ...target };
  if (hasProductionMarker(host, database)) {
    return { allow: false, reason: 'Production marker in database host or name; APPLY/UNDO refused.', ...target };
  }
  if (!flags.expectHost) return { allow: false, reason: 'APPLY/UNDO requires --expect-host <hostname> or EXPECT_DB_HOST.', ...target };
  if (normalizeHost(flags.expectHost) !== host) return { allow: false, reason: 'Expected host does not match the connection host; refused.', ...target };
  return { allow: true, reason: 'Expected host matches; no repository production marker found.', ...target };
}
