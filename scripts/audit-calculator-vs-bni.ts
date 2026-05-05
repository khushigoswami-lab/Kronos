#!/usr/bin/env node
// Read-only audit: compare our calculator's score (computed in memory) for
// each active member to BNI's published score from Evolution.csv. Does NOT
// write to MonthlyScore — Sasha's directive is to preserve csv-import rows.
//
// Usage:
//   npx tsx scripts/audit-calculator-vs-bni.ts \
//     --csv ./Evolution.csv \
//     --month 2026-04 \
//     --chapter <chapterIdOrSlug>
//
// Output: stdout summary table + writes ./tmp_audit/dry-run-result.json.

import fs from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { calculateMemberScore } from "@/lib/scoring/calculator";

interface CliArgs {
  csv: string;
  month: string;
  chapter: string;
}

function parseArgs(): CliArgs {
  const args: Partial<CliArgs> = {};
  for (let i = 2; i < process.argv.length; i++) {
    const flag = process.argv[i];
    const value = process.argv[i + 1];
    if (flag === "--csv") {
      args.csv = value;
      i++;
    } else if (flag === "--month") {
      args.month = value;
      i++;
    } else if (flag === "--chapter") {
      args.chapter = value;
      i++;
    }
  }
  if (!args.csv || !args.month || !args.chapter) {
    console.error(
      "Usage: tsx scripts/audit-calculator-vs-bni.ts --csv <path> --month YYYY-MM --chapter <id-or-slug>"
    );
    process.exit(1);
  }
  return args as CliArgs;
}

function normalize(s: string): string {
  return String(s || "")
    .toUpperCase()
    .replace(/[.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function colorFromScore(s: number): "GREEN" | "AMBER" | "RED" | "GREY" {
  if (s >= 70) return "GREEN";
  if (s >= 50) return "AMBER";
  if (s >= 30) return "RED";
  return "GREY";
}

async function main() {
  const args = parseArgs();

  // Resolve chapter id (accept either UUID or slug)
  const chapter = await prisma.chapter.findFirst({
    where: { OR: [{ id: args.chapter }, { slug: args.chapter }] },
    select: { id: true, name: true, slug: true, membershipFee: true },
  });
  if (!chapter) {
    console.error(`Chapter not found: ${args.chapter}`);
    process.exit(1);
  }

  const csvText = fs.readFileSync(args.csv, "utf8").replace(/^﻿/, "");
  const csvLines = csvText.split(/\r?\n/).filter(Boolean);
  csvLines.shift(); // header
  const bni = new Map<string, { rawName: string; score: number; color: string }>();
  for (const line of csvLines) {
    const [name, scoreStr] = line.split(",");
    const score = Number(scoreStr);
    if (!name || Number.isNaN(score)) continue;
    bni.set(normalize(name), { rawName: name.trim(), score, color: colorFromScore(score) });
  }

  const members = await prisma.member.findMany({
    where: { chapterId: chapter.id, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true },
  });

  const rows: Array<{
    name: string;
    bni: number;
    bniColor: string;
    app: number;
    appColor: string;
    delta: number;
    components: {
      attendance: number;
      oneToOne: number;
      ceu: number;
      referral: number;
      tyfcb: number;
      visitor: number;
      sponsor: number;
    };
  }> = [];
  const onlyInBni: string[] = [];
  const onlyInDb: string[] = [];

  for (const m of members) {
    const result = await calculateMemberScore(m.id, args.month, chapter.id);
    if (!result) continue;
    const total =
      result.attendance.score +
      result.oneToOne.score +
      result.ceu.score +
      result.referral.score +
      result.tyfcb.score +
      result.visitor.score +
      result.sponsor.score;

    const fullName = `${m.firstName} ${m.lastName}`.trim();
    const key = normalize(fullName);
    const b = bni.get(key);
    if (!b) {
      onlyInDb.push(fullName);
      continue;
    }

    rows.push({
      name: fullName,
      bni: b.score,
      bniColor: b.color,
      app: total,
      appColor: colorFromScore(total),
      delta: total - b.score,
      components: {
        attendance: result.attendance.score,
        oneToOne: result.oneToOne.score,
        ceu: result.ceu.score,
        referral: result.referral.score,
        tyfcb: result.tyfcb.score,
        visitor: result.visitor.score,
        sponsor: result.sponsor.score,
      },
    });
  }

  const dbKeys = new Set(members.map((m) => normalize(`${m.firstName} ${m.lastName}`)));
  for (const [k, b] of bni) {
    if (!dbKeys.has(k)) onlyInBni.push(b.rawName);
  }

  rows.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.name.localeCompare(b.name));

  // Summary table
  const fmt = (s: string | number, w: number, right = false) => {
    let out = String(s);
    if (out.length > w) out = out.slice(0, w);
    return right ? out.padStart(w) : out.padEnd(w);
  };

  console.log("=".repeat(94));
  console.log(
    `Calculator vs BNI — chapter ${chapter.name} (${chapter.slug}) — month ${args.month} (DRY-RUN, no DB writes)`
  );
  console.log(`Membership fee: ${chapter.membershipFee}`);
  console.log("=".repeat(94));
  console.log(
    fmt("Member", 28) +
      "  " +
      fmt("BNI", 4, true) +
      " " +
      fmt("App", 4, true) +
      " " +
      fmt("Delta", 5, true) +
      "  " +
      fmt("BNI-Col", 7) +
      " " +
      fmt("App-Col", 7)
  );
  console.log("-".repeat(94));
  let bigGaps = 0;
  let colorMismatch = 0;
  let biasSum = 0;
  for (const r of rows) {
    if (Math.abs(r.delta) >= 10) bigGaps++;
    if (r.bniColor !== r.appColor) colorMismatch++;
    biasSum += r.delta;
    console.log(
      fmt(r.name, 28) +
        "  " +
        fmt(r.bni, 4, true) +
        " " +
        fmt(r.app, 4, true) +
        " " +
        fmt((r.delta > 0 ? "+" : "") + r.delta, 5, true) +
        "  " +
        fmt(r.bniColor, 7) +
        " " +
        fmt(r.appColor, 7)
    );
  }
  console.log("-".repeat(94));
  const meanDelta = rows.length ? (biasSum / rows.length).toFixed(2) : "0.00";
  const meanAbs = rows.length
    ? (rows.reduce((s, r) => s + Math.abs(r.delta), 0) / rows.length).toFixed(2)
    : "0.00";
  console.log(`compared:        ${rows.length}`);
  console.log(`|Δ| ≥ 10:        ${bigGaps}`);
  console.log(`color mismatch:  ${colorMismatch}`);
  console.log(`mean delta:      ${meanDelta}  (positive = app overshoots BNI)`);
  console.log(`mean |delta|:    ${meanAbs}`);
  console.log(`only in BNI CSV: ${onlyInBni.length}  ${onlyInBni.join(", ") || "-"}`);
  console.log(`only in app DB:  ${onlyInDb.length}  ${onlyInDb.join(", ") || "-"}`);

  const outDir = "./tmp_audit";
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "dry-run-result.json");
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        month: args.month,
        chapter: { id: chapter.id, name: chapter.name, slug: chapter.slug },
        membershipFee: chapter.membershipFee,
        rows,
        onlyInBni,
        onlyInDb,
        stats: {
          compared: rows.length,
          bigGaps,
          colorMismatch,
          meanDelta: Number(meanDelta),
          meanAbsDelta: Number(meanAbs),
        },
      },
      null,
      2
    )
  );
  console.log(`\nwrote ${outPath}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
