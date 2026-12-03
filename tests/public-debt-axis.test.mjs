import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

// "3,21 mila mld" wrapped on two lines and ran into the month labels: the axis speaks
// billions with the site's thousands separator, on one short line.
const { debtAxisLabel } = await import("../src/components/charts/public-debt-axis.ts");

test("debt axis ticks read as whole billions with a thousands separator", () => {
  assert.equal(debtAxisLabel(3_210_400_000_000), "3.210 mld");
  assert.equal(debtAxisLabel(3_080_000_000_000), "3.080 mld");
  assert.ok(debtAxisLabel(3_210_400_000_000).length <= 9);
});
