// Operators in the per-entity ANAC pages carry a ref numbered inside that entity
// (op-000001, six digits). The operator page accepts only national refs
// (op-00000001, eight digits) from the national index: a local ref used as a link
// always ends on «Operatore non trovato», and on every Comune the first five
// links pointed at op-000001..op-000005. Only a national ref may become a link.
import assert from "node:assert/strict";
import test from "node:test";

import "./helpers/register-ts-alias.mjs";

const { anacOperatorPageHref, comuniTopOperators } = await import("../src/lib/anac-operator-link.ts");

test("a national operator ref links to its page", () => {
  assert.equal(anacOperatorPageHref("op-00002248"), "/appalti/operatori/op-00002248");
});

test("an entity-local ref never becomes an operator link", () => {
  for (const ref of ["op-000001", "op-000005", "op-0000001", "op-000000001", "", "op-0000224x", "../op-00002248"]) {
    assert.equal(anacOperatorPageHref(ref), null, ref);
  }
});

// The Comune page listed the first five operators in file order (by local ref)
// under «Operatori più frequenti»: in Mantova five operators with one or two
// awards. The list must follow the award count ranking of the entity page.
test("the Comune top operators follow the award count ranking, not the file order", () => {
  const op = (ref, name, awardCount, rankByCount) => ({ ref, name, nameVariants: 1, awardCount, attributedAwardCount: awardCount, attributedValue: "1", rankByCount, rankByValue: rankByCount });
  const operators = [
    op("op-000001", "ALFA", 1, 4),
    op("op-000002", "BETA", 9, 1),
    op("op-000003", "GAMMA", 1, 4),
    op("op-000004", "DELTA", 5, 2),
    op("op-000005", "EPSILON", 2, 3),
    op("op-000006", "ZETA", 1, 4),
  ];
  assert.deepEqual(comuniTopOperators(operators, 5).map((item) => item.name), ["BETA", "DELTA", "EPSILON", "ALFA", "GAMMA"]);
});
