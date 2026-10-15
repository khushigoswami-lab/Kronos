/** Pure offline planning: no Prisma, env file, network, or database access. */
import fs from "node:fs";
import crypto from "node:crypto";
import { MemberMatcher } from "../../src/lib/import/member-matcher";
import { normalizeName } from "../../src/lib/import/fuzzy-match";
import { matchRosterNames, normalizeRosterName, type RosterIdentity } from "../../src/lib/import/roster-matcher";

type Member = RosterIdentity & { email: string };
type Row = { fullName: string; firstName: string; lastName: string };
type Decision = { action: "link" | "review" | "create"; member: number | null };
const legacyName = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

export function compareRoster(input: { members: Member[]; rows: Row[] }) {
  const members = input.members;
  const reviewer = new MemberMatcher(members, { exactThreshold: 101, fuzzyThreshold: 101 });
  const revised = matchRosterNames(members, input.rows);
  return input.rows.map((row, index) => {
    const email = `${normalizeName(row.firstName)}.${normalizeName(row.lastName || "unknown")}@kronos.bni`.replace(/\s+/g, "");
    const oldExact = members.filter(m => legacyName(`${m.firstName} ${m.lastName}`) === legacyName(row.fullName));
    const oldSuggestion = reviewer.matchName(row.fullName);
    const reordered = members.some(m => legacyName(`${m.firstName} ${m.lastName}`).split(" ").sort().join(" ") === legacyName(row.fullName).split(" ").sort().join(" "));
    const emailMember = members.find(m => m.email === email);
    let before: Decision;
    if (oldExact.length === 1) before = { action: "link", member: members.indexOf(oldExact[0]) };
    else if (oldExact.length > 1 || reordered || oldSuggestion.memberId || oldSuggestion.suggestions?.length) before = { action: "review", member: null };
    else if (emailMember) before = legacyName(`${emailMember.firstName} ${emailMember.lastName}`) === legacyName(row.fullName)
      ? { action: "link", member: members.indexOf(emailMember) } : { action: "review", member: null };
    else before = { action: "create", member: null };

    const exact = revised.matched.find(m => m.inputName === row.fullName);
    const unmatched = revised.unmatched.find(m => m.inputName === row.fullName);
    let after: Decision;
    if (exact) after = { action: "link", member: members.findIndex(m => m.id === exact.memberId) };
    else if (unmatched?.resolution === "ambiguous") after = { action: "review", member: null };
    else if (emailMember) after = !emailMember.waitingForBni || normalizeRosterName(`${emailMember.firstName} ${emailMember.lastName}`) === normalizeRosterName(row.fullName)
      ? { action: "link", member: members.indexOf(emailMember) } : { action: "review", member: null };
    else after = { action: "create", member: null };
    const changed = JSON.stringify(before) !== JSON.stringify(after);
    const classification = !changed ? "unchanged" : before.action === "link" && after.action === "link"
      ? "identity-changed" : after.action === "link" ? (exact ? "deterministic-normalization" : "established-email-adoption")
      : after.action === "create" ? "new-name-unblocked" : "review-required";
    return { row: index, before, after, classification };
  });
}

export function runComparisonCli() {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 4 || args[0] !== "--input" || args[2] !== "--output") throw new Error();
    const raw = fs.readFileSync(args[1]);
    const input = JSON.parse(raw.toString());
    if (!Array.isArray(input.members) || !Array.isArray(input.rows)
      || input.members.some((m: Member) => typeof m.id !== "string" || typeof m.firstName !== "string" || typeof m.lastName !== "string" || typeof m.email !== "string" || typeof m.waitingForBni !== "boolean")
      || input.rows.some((r: Row) => typeof r.fullName !== "string" || typeof r.firstName !== "string" || typeof r.lastName !== "string")) throw new Error();
    const results = compareRoster(input);
    const deltas = results.filter(r => r.classification !== "unchanged");
    // A change is intended only when the owner explicitly enumerates it in the
    // private input. Classification by this script never grants acceptance.
    const expected = Array.isArray(input.expectedDeltas) ? input.expectedDeltas : [];
    const unintended = deltas.filter(delta => !expected.some((e: unknown) => JSON.stringify(e) === JSON.stringify(delta)));
    const missingExpected = expected.filter((e: unknown) => !deltas.some(delta => JSON.stringify(e) === JSON.stringify(delta)));
    const receipt = { inputSha256: crypto.createHash("sha256").update(raw).digest("hex"), members: input.members.length,
      rows: results.length, deltas, unintendedDifferences: unintended.length, missingExpected: missingExpected.length,
      pass: unintended.length === 0 && missingExpected.length === 0 };
    fs.writeFileSync(args[3], JSON.stringify(receipt, null, 2), { flag: "wx" });
    console.log(JSON.stringify({ members: receipt.members, rows: receipt.rows, deltas: deltas.length,
      unintendedDifferences: receipt.unintendedDifferences, pass: receipt.pass }));
    process.exitCode = receipt.pass ? 0 : 1;
  } catch {
    console.error("Offline comparison failed: explicit valid --input JSON and a new --output path are required. No input values are logged.");
    process.exitCode = 2;
  }
}

if (require.main === module) runComparisonCli();
