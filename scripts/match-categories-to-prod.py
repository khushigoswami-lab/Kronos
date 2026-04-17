"""Match pptx-extracted (name, category, company) rows to prod Member rows
and generate UPDATE statements for MemberProfile.presentingCategory, but only
when the current value is blank. Conservative: never clobbers an
already-authored Display Category.
"""
import csv
import re
import sys
from pathlib import Path

PROD_DUMP = Path("d:/Projects/GoGreen/scripts/prod-members.txt")  # id|firstName|lastName|chapterId|status|currentCategory
CSV_IN = Path("d:/Projects/GoGreen/scripts/member-categories-extracted.csv")
SQL_OUT = Path("d:/Projects/GoGreen/scripts/update-display-categories.sql")

TITLE_PREFIX_RE = re.compile(r"^(dr|mr|ms|mrs|ca|cs|adv|er|sri|smt)\.?\s*", re.IGNORECASE)

def norm(name: str) -> str:
    s = name.strip()
    # strip repeating title prefixes (handles "Dr. Mr X" corner cases)
    prev = None
    while prev != s:
        prev = s
        s = TITLE_PREFIX_RE.sub("", s)
    s = s.replace(".", " ").replace("-", " ")
    s = re.sub(r"\s+", " ", s).strip().lower()
    # drop consonant doublings that sometimes appear in the deck
    # (e.g., "Swapnnil", "Shahh", "Sshah") — gentle normalization
    s = re.sub(r"(.)\1", r"\1", s)
    return s

def load_prod():
    rows = []
    for line in PROD_DUMP.read_text(encoding="utf-8", errors="replace").splitlines():
        parts = line.split("|")
        if len(parts) < 6:
            continue
        mid, fn, ln, cid, status, cur = parts[0], parts[1], parts[2], parts[3], parts[4], parts[5]
        rows.append({
            "id": mid, "firstName": fn, "lastName": ln, "chapterId": cid,
            "status": status, "current": cur, "normFull": norm(f"{fn} {ln}"),
        })
    return rows

def load_csv():
    rows = []
    with CSV_IN.open("r", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            rows.append({
                "name": r["name"], "category": r["category"], "company": r["company"],
                "normName": norm(r["name"]),
            })
    return rows

def main():
    prod = load_prod()
    pptx = load_csv()
    # Index by normName with dedup detection
    prod_index = {}
    prod_dupes = {}
    for p in prod:
        k = p["normFull"]
        if k in prod_index:
            prod_dupes.setdefault(k, [prod_index[k]]).append(p)
        else:
            prod_index[k] = p

    to_update, already_same, conflict, unmatched, ambiguous = [], [], [], [], []
    for row in pptx:
        key = row["normName"]
        if key in prod_dupes:
            ambiguous.append((row, prod_dupes[key]))
            continue
        p = prod_index.get(key)
        if not p:
            # Try a softer match: first + last first-initial, or last name alone
            candidates = [x for x in prod if x["normFull"].split()[:1] == key.split()[:1] and x["normFull"].split()[-1:] == key.split()[-1:]]
            if len(candidates) == 1:
                p = candidates[0]
            else:
                unmatched.append(row)
                continue
        cur = (p["current"] or "").strip()
        want = row["category"].strip()
        if not cur:
            to_update.append({"member": p, "pptx": row})
        elif cur.lower() == want.lower():
            already_same.append({"member": p, "pptx": row})
        else:
            conflict.append({"member": p, "pptx": row})

    print(f"== SUMMARY ==")
    print(f"  pptx rows            : {len(pptx)}")
    print(f"  prod active members  : {len(prod)}")
    print(f"  will update (blank)  : {len(to_update)}")
    print(f"  already same value   : {len(already_same)}")
    print(f"  CONFLICT (differs)   : {len(conflict)}")
    print(f"  unmatched in prod    : {len(unmatched)}")
    print(f"  ambiguous dup names  : {len(ambiguous)}")
    print()

    if to_update:
        print("== WILL UPDATE ==")
        for u in to_update:
            print(f"  {u['member']['firstName']:<15} {u['member']['lastName']:<20} -> {u['pptx']['category']}")
        print()

    if conflict:
        print("== CONFLICTS (NOT WRITING) — current value vs pptx ==")
        for c in conflict:
            p, r = c["member"], c["pptx"]
            print(f"  {p['firstName']} {p['lastName']}: DB={p['current']!r}  vs  pptx={r['category']!r}")
        print()

    if unmatched:
        print("== UNMATCHED NAMES IN PPTX (no prod row) ==")
        for r in unmatched:
            print(f"  {r['name']!r}  category={r['category']!r}")
        print()

    if ambiguous:
        print("== AMBIGUOUS (multiple prod rows, NOT WRITING) ==")
        for r, ps in ambiguous:
            names = [p["firstName"] + " " + p["lastName"] + " (" + p["id"] + ")" for p in ps]
            print(f"  {r['name']!r} matches {names}")
        print()

    # Emit SQL for the clean updates only
    if to_update:
        lines = [
            "-- Seed MemberProfile.presentingCategory (Display Category) from the Apr 2026 PPT.",
            "-- Only writes where the current value is NULL or empty string.",
            "BEGIN;",
        ]
        for u in to_update:
            cat = u["pptx"]["category"].replace("'", "''")
            mid = u["member"]["id"]
            lines.append(
                f"UPDATE \"MemberProfile\" SET \"presentingCategory\" = '{cat}' "
                f"WHERE \"memberId\" = '{mid}' AND COALESCE(NULLIF(TRIM(\"presentingCategory\"), ''), '') = '';"
            )
        lines.append("COMMIT;")
        SQL_OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
        print(f"SQL written to {SQL_OUT}  ({len(to_update)} UPDATE statements)")

if __name__ == "__main__":
    main()
