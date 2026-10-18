/** Offline operator tool. DATABASE_URL must be supplied explicitly; never loads .env. */
import { PrismaClient } from '@prisma/client';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { canonicalHash, conversionMarkdown, parseConversionArgs } from './clone-conversion-core.mjs';
import { guardDbTarget, parseDbTargetFlags } from './db-target-guard.mjs';
import { applyConversionReport, createConversionReport, rollbackConversion, writeDurableJson, type ConversionReport } from './clone-conversion-store.ts';

export function databaseIdentity(databaseUrl: string) {
  const url = new URL(databaseUrl);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.pathname || url.pathname === '/') throw Error('An explicit PostgreSQL database identity is required.');
  // Passwords and DSNs never enter artifacts or stdout.
  return canonicalHash({ protocol: 'postgresql', hostname: url.hostname, port: url.port || '5432', database: url.pathname, schema: url.searchParams.get('schema') || 'public', user: url.username });
}
export function readMeetingCatalog() {
  const directory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../ppt-service');
  const bytes = execFileSync(process.env.PPT_COPY_PYTHON || 'python', ['-B', '-c', 'import json; from meeting_config import MEETING_SLIDES; print(json.dumps(MEETING_SLIDES))'], { cwd: directory, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 });
  const catalog: unknown = JSON.parse(bytes);
  if (!Array.isArray(catalog)) throw Error('Meeting catalog is invalid.');
  return catalog;
}

export async function main(argv: string[]) {
  const targetFlags = parseDbTargetFlags(argv, process.env.EXPECT_DB_HOST);
  const args = parseConversionArgs(targetFlags.argv);
  const url = process.env.DATABASE_URL;
  if (!url) throw Error('Explicit DATABASE_URL is required. This tool never reads .env.');
  const target = guardDbTarget(url, { mode: args.mode, expectHost: targetFlags.expectHost });
  if (!target.allow) throw Error(target.reason);
  if (args.mode === 'report' || args.mode === 'dry-run') console.log(JSON.stringify({ host: target.host, database: target.database }));
  const identity = databaseIdentity(url);
  const db = new PrismaClient({ datasources: { db: { url } } });
  try {
    if (args.mode === 'rollback') {
      console.log(JSON.stringify(await rollbackConversion(db, path.resolve(args.rollback!), args.chapter, identity), null, 2));
      return;
    }
    const catalog = readMeetingCatalog();
    if (args.mode === 'apply') {
      const report = JSON.parse(await readFile(path.resolve(args.reportFile!), 'utf8')) as ConversionReport;
      if (report.state.chapter.slug !== args.chapter) throw Error('Report chapter does not match --chapter.');
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = path.resolve(args.backup || `backups/clone-conversion-${encodeURIComponent(args.chapter)}-${timestamp}.json`);
      if (!args.backup) await mkdir(path.dirname(filename), { recursive: true });
      console.log(JSON.stringify(await applyConversionReport(db, report, catalog, identity, filename), null, 2));
      return;
    }
    const report = await createConversionReport(db, args.chapter, catalog, identity, args);
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = path.resolve(args.output || `artifacts/day1/copy-report-${encodeURIComponent(args.chapter)}-${timestamp}.json`);
    await mkdir(path.dirname(filename), { recursive: true });
    await writeDurableJson(filename, report);
    const markdownFilename = filename.replace(/\.json$/i, '') + '.md';
    // Exclusive file creation, just like the pinned JSON report.
    const { open } = await import('node:fs/promises');
    const handle = await open(markdownFilename, 'wx', 0o600);
    try { await handle.writeFile(conversionMarkdown(report), 'utf8'); await handle.sync(); } finally { await handle.close(); }
    console.log(JSON.stringify({ mode: args.mode, reportFile: filename, markdownFile: markdownFilename, stateHash: report.stateHash, reportHash: report.reportHash,
      eligible: report.plan.candidates.filter(candidate => candidate.eligible).length,
      unchanged: report.plan.candidates.filter(candidate => !candidate.eligible).length,
      groups: report.plan.groups.map(({ name, count }) => ({ name, count })),
      pairs: report.plan.candidates.map(({ copyId, copyKey, rootId, rootKey, group, status, eligible, differences }) =>
        ({ copyId, copyKey, rootId, rootKey, group, status, eligible, differenceCount: differences.length })),
    }, null, 2));
  } finally { await db.$disconnect(); }
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main(process.argv.slice(2)).catch(error => {
    // Prisma errors may contain database details. Report a bounded operator
    // failure without echoing a DSN, credential, or database row payload.
    console.error(error instanceof Error && !('clientVersion' in error) ? error.message : 'Conversion failed. No successful transaction was committed. Check the disposable/operator database and report.');
    process.exitCode = 1;
  });
}
