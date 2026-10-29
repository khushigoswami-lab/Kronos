/**
 * SEC-1 shared recipient cases, used by src/lib/member-access/recipient.test.ts
 * and src/lib/member-access/sec1-regression.test.ts. Later SEC packs extend it.
 */
export const SEC1_UNUSABLE_EMAILS: readonly unknown[] = [
  // not a string
  undefined, null, 42, true, {}, [], ["owner@company.co.in"],
  // blank or whitespace-only
  "", "   ", "\t\n ",
  // literal PLACEHOLDER, any case, trimmed
  "PLACEHOLDER", "placeholder", "  Placeholder  ",
  // pending imports
  "pending-member@company.co.in", "PENDING-abc@gmail.com",
  // fabricated BNI addresses: domain ends in .bni, any case
  "sasha.shah@kronos.bni", "Sasha.Shah@KRONOS.BNI", "unknown.unknown@chapter.Bni",
  // seating placeholders and their subdomains
  "seat1.chapter@seating.placeholder", "Legacy@Seating.Placeholder", "x@abcd.seating.placeholder",
  // reserved domains and their subdomains (old email.ts:20)
  "admin-12345@example.com", "test@example.org", "user@example.net", "a@mail.example.com",
  "john@test.com", "x@test.org", "x@test.net", "dev@localhost",
  // reserved endings (old email.ts:21)
  "anyone@domain.test", "mock@subdomain.invalid", "x@foo.example", "x@foo.localhost", "admin@chapter.example.test",
  // broad "@example." match (old email.ts:22)
  "a@example.co.in", "x@Example.In",
  // syntax: the one validator
  "not-an-email", "a@", "@company.co.in", "a b@company.co.in", "a@company", "a@@company.co.in", "a@company .co.in",
  // recipient-list delimiters inside one stored value
  "a@x.in,b.in", "a@x.in;b.in",
  // address-parser wrappers and a trailing dot: they hide the reserved prefix or suffix from the checks above
  "<bad@foo.test>", "<sasha.shah@kronos.bni>",
  "<seat1@seating.placeholder>", "<pending-member@company.co.in>",
  "bad@foo.test.",
];

/** [input, expected normalized output]. These must survive: the rule is not "reject everything". */
export const SEC1_USABLE_EMAILS: readonly (readonly [string, string])[] = [
  ["owner@company.co.in", "owner@company.co.in"],
  ["  Owner@Company.co.in ", "owner@company.co.in"],
  ["member@gmail.com", "member@gmail.com"],
  ["developer02@technodoc.in", "developer02@technodoc.in"],
  ["president@bnikronos.in", "president@bnikronos.in"],
  ["x@bni.in", "x@bni.in"], // ".bni" only matters as the last label
  ["placeholder@company.co.in", "placeholder@company.co.in"], // PLACEHOLDER only as the whole value
  ["pending@company.co.in", "pending@company.co.in"], // only the "pending-" prefix
  ["x@notexample.com", "x@notexample.com"], // reserved match is not a loose substring
  ["Member+tag@Sub.Company.CO.IN", "member+tag@sub.company.co.in"], // plus tag, subdomain and upper case survive together
];
