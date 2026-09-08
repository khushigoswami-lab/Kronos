import { test } from "node:test";
import assert from "node:assert/strict";
import { titleCaseName } from "../../src/lib/utils/title-case-name.mjs";

test("uppercase full name → title case", () => {
  assert.equal(titleCaseName("ANKUSH DHARIKAR"), "Ankush Dharikar");
});

test("lowercase full name → title case", () => {
  assert.equal(titleCaseName("ankush dharikar"), "Ankush Dharikar");
});

test("Dr with dot and space stays as Dr.", () => {
  assert.equal(titleCaseName("Dr. Ronak Patel"), "Dr. Ronak Patel");
});

test("Dr without dot gets a dot", () => {
  assert.equal(titleCaseName("Dr Keyur Akbari"), "Dr. Keyur Akbari");
});

test("Dr.Name with no space gets a space inserted", () => {
  assert.equal(titleCaseName("Dr.Binny Chauhan"), "Dr. Binny Chauhan");
});

test("all-caps Dr.NAME normalizes fully", () => {
  assert.equal(titleCaseName("DR.BINNY CHAUHAN"), "Dr. Binny Chauhan");
});

test("CA prefix stays all-caps, no dot", () => {
  assert.equal(titleCaseName("ca saharsh gandhi"), "CA Saharsh Gandhi");
});

test("CS prefix no space gets spaced (uppercase name start)", () => {
  assert.equal(titleCaseName("CSJaymeen Trivedi"), "CS Jaymeen Trivedi");
});

test("title with trailing dot after CA is dropped (convention: no dot)", () => {
  assert.equal(titleCaseName("CA.Saharsh Gandhi"), "CA Saharsh Gandhi");
});

test("preserves author spelling — Virral stays Virral", () => {
  assert.equal(titleCaseName("Virral Shah"), "Virral Shah");
});

test("preserves author spelling — Dhrumell stays Dhrumell", () => {
  assert.equal(titleCaseName("Dhrumell Shah"), "Dhrumell Shah");
});

test("empty string returns empty string", () => {
  assert.equal(titleCaseName(""), "");
});

test("single word title-case", () => {
  assert.equal(titleCaseName("gaurang"), "Gaurang");
});

test("extra whitespace collapses", () => {
  assert.equal(titleCaseName("  Dr.   ronak    patel  "), "Dr. Ronak Patel");
});

// C13 regression: prefix glue must not split words like Dream/Drama
test("Dream Motors is not split into Dr. Eam Motors", () => {
  assert.equal(titleCaseName("Dream Motors"), "Dream Motors");
});

test("Drama Queen is not split into Dr. Ama Queen", () => {
  assert.equal(titleCaseName("Drama Queen"), "Drama Queen");
});

test("Dr. Binny Shah still works after regex fix", () => {
  assert.equal(titleCaseName("Dr. Binny Shah"), "Dr. Binny Shah");
});

test("CA Sharma still works after regex fix", () => {
  assert.equal(titleCaseName("CA Sharma"), "CA Sharma");
});

// C13 all-caps DB input regression: all-caps words must not be split
test("all-caps DREAM MOTORS is not split (DB input)", () => {
  assert.equal(titleCaseName("DREAM MOTORS"), "Dream Motors");
});

test("all-caps DRAMA CLUB is not split (DB input)", () => {
  assert.equal(titleCaseName("DRAMA CLUB"), "Drama Club");
});

test("all-caps DR BINNY SHAH gets Dr. prefix (DB input)", () => {
  assert.equal(titleCaseName("DR BINNY SHAH"), "Dr. Binny Shah");
});

test("Dr, with comma normalizes to Dr.", () => {
  assert.equal(titleCaseName("Dr, Nitinkumar Rathod"), "Dr. Nitinkumar Rathod");
});

test("all-caps DR, with comma normalizes to Dr.", () => {
  assert.equal(titleCaseName("DR, NITINKUMAR RATHOD"), "Dr. Nitinkumar Rathod");
});

test("CA, with comma normalizes to CA without punctuation", () => {
  assert.equal(titleCaseName("CA, Saharsh Gandhi"), "CA Saharsh Gandhi");
});

