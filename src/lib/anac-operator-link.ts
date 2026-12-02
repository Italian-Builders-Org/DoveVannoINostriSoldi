import { isAnacOperatorRef } from "@/lib/data/anac-operator-awards-index";
import { sortOperatorsForConcentration, type AnacEntityProcurementPageRecord } from "@/lib/data/anac-entity-procurement-page";

/**
 * Link to the national operator page, only for a national ref (op-00000001).
 * The per-entity ANAC pages number their operators inside each entity
 * (op-000001): those refs name nothing in the national index, so they get no
 * link instead of one that always ends on «Operatore non trovato».
 */
export function anacOperatorPageHref(ref: string): `/appalti/operatori/${string}` | null {
  return isAnacOperatorRef(ref) ? `/appalti/operatori/${ref}` : null;
}

/**
 * «Operatori più frequenti» of a Comune: the entity operators in award count
 * order (ties by name), as on the entity procurement page. The stored order
 * follows the local ref, so slicing it unsorted listed arbitrary operators.
 */
export function comuniTopOperators(operators: AnacEntityProcurementPageRecord["operators"], limit: number) {
  return sortOperatorsForConcentration(operators, "count").slice(0, limit);
}
