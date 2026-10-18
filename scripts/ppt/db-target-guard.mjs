/** Pure startup policy: never reads process.env, opens a connection, or echoes a DSN. */
// Production evidence: scripts/deploy-zero-downtime.sh:203-204,300;
// docker-compose.yml:62; .gitlab-ci.yml:18-19,408-409. See NOTES.md.
const productionMarkers = ['bni_tlr', 'kronos.letsdoitsmartly.com', 'bni.letsdoitsmartly.com', '192.168.10.61'];
const normalizeHost = host => host.toLowerCase().replace(/\.$/, '');

/** Remove the shared option before either tool's existing argument parser. */
export function parseDbTargetFlags(argv, environmentHost) {
  const remaining = [];
  let expectHost = environmentHost;
  let seen = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] !== '--expect-host') { remaining.push(argv[i]); continue; }
    const value = argv[++i];
    if (seen || !value || value.startsWith('--')) throw Error('One --expect-host <hostname> value is required.');
    expectHost = value;
    seen = true;
  }
  return { argv: remaining, expectHost };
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
  if (['report', 'dry-run'].includes(flags.mode)) return { allow: true, reason: 'Read-only target identified.', ...target };
  if (!['apply', 'undo', 'rollback'].includes(flags.mode)) return { allow: false, reason: 'Unknown database operation; refused.', ...target };
  if (productionMarkers.some(marker => host.includes(marker) || database.toLowerCase().includes(marker))) {
    return { allow: false, reason: 'Production marker in database host or name; APPLY/UNDO refused.', ...target };
  }
  if (!flags.expectHost) return { allow: false, reason: 'APPLY/UNDO requires --expect-host <hostname> or EXPECT_DB_HOST.', ...target };
  if (normalizeHost(flags.expectHost) !== host) return { allow: false, reason: 'Expected host does not match the connection host; refused.', ...target };
  return { allow: true, reason: 'Expected host matches; no repository production marker found.', ...target };
}
