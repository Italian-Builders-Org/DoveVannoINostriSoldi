import assert from "node:assert/strict";
import test from "node:test";

import { timeScale } from "../src/lib/ex-ilva-timeline.ts";

const KEYS = new Set([1955, 1960, 1965, 1975, 1995, 2012, 2015, 2026]);
const scale = timeScale(1955, 2026, KEYS);

test("every year can be reached from its own position", () => {
  for (let year = 1955; year <= 2026; year += 1) assert.equal(scale.yearAt(scale.centre(year)), year);
});

test("positions outside the scale stop at the ends", () => {
  assert.equal(scale.yearAt(-5), 1955);
  assert.equal(scale.yearAt(scale.total + 5), 2026);
  assert.equal(scale.centre(1900), scale.centre(1955));
  assert.equal(scale.start(2027), scale.total);
});

test("key years take the same room and long gaps are compressed", () => {
  const width = (year) => scale.start(year + 1) - scale.start(year);
  for (const year of KEYS) assert.ok(Math.abs(width(year) - 1) < 1e-9, String(year));
  let gap = 0;
  for (let year = 1976; year < 1995; year += 1) gap += width(year);
  assert.ok(Math.abs(gap - 1.5) < 1e-9, `1976-1994: ${gap}`);
  assert.ok(Math.abs(width(2013) - 0.3) < 1e-9, "a short gap keeps its own size");
});

test("time never runs backwards along the scale", () => {
  let previous = -1;
  for (let year = 1955; year <= 2026; year += 1) {
    assert.ok(scale.centre(year) > previous);
    previous = scale.centre(year);
  }
});
