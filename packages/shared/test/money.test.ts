import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allocate, divRound, inclusiveTax, parseMoney, percent, timesQty } from "../src/money.ts";

const v = JSON.parse(readFileSync(new URL("../fixtures/money-vectors.json", import.meta.url), "utf8"));

test("divRound matches shared vectors", () => {
  for (const [n, d, want] of v.divRound) assert.equal(divRound(n, d), want, `${n}/${d}`);
});
test("timesQty matches shared vectors", () => {
  for (const [p, q, want] of v.timesQty) assert.equal(timesQty(p, q), want, `${p}x${q}`);
});
test("percent matches shared vectors", () => {
  for (const [a, bp, want] of v.percent) assert.equal(percent(a, bp), want);
});
test("inclusiveTax matches shared vectors", () => {
  for (const [a, bp, want] of v.inclusiveTax) assert.equal(inclusiveTax(a, bp), want);
});
test("allocate matches shared vectors and sums exactly", () => {
  for (const [a, w, want] of v.allocate) {
    const got = allocate(a, w);
    assert.deepEqual(got, want);
    assert.equal(got.reduce((x: number, y: number) => x + y, 0), a);
  }
});
test("parseMoney matches shared vectors", () => {
  for (const [s, want] of v.parse) assert.equal(parseMoney(s), want);
  assert.throws(() => parseMoney("1.234"));
});
