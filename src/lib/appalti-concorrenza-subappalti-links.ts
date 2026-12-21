import "server-only";

import { anacOperatorPageHref } from "@/lib/anac-operator-link";
import { searchAnacOperators } from "@/lib/data/anac-operator-awards-index";
import type {
  SubappaltiConcorrenzaPresentation,
  SubappaltiConcorrenzaView,
} from "@/lib/appalti-concorrenza-subappalti";

function collapseSearchKey(value: string): string {
  return value.normalize("NFKC").toUpperCase().replace(/[^0-9A-Z]+/g, "");
}

function queryFromDenominazione(label: string, cf: string): string | null {
  const trimmed = label.trim();
  if (/^CF\s+[0-9]{11}/i.test(trimmed)) return cf.length >= 3 ? cf : null;
  const words = trimmed.replace(/[^\p{L}\p{N}\s'.]/gu, " ").trim();
  if (words.length < 3) return cf.length >= 3 ? cf : null;
  return words.slice(0, 80);
}

function resolveOperatorRef(label: string, cf: string): string | null {
  const query = queryFromDenominazione(label, cf);
  if (!query) return null;
  const result = searchAnacOperators({ q: query, limit: 8 });
  if (result.hits.length === 0) return null;
  const targetKey = collapseSearchKey(label.replace(/^CF\s+[0-9]{11}\s*/i, ""));
  if (targetKey.length >= 3) {
    const exact = result.hits.find((hit) => hit.searchKey === targetKey || collapseSearchKey(hit.name) === targetKey);
    if (exact) return exact.ref;
  }
  if (result.hits.length === 1 && result.matched === 1) return result.hits[0].ref;
  return null;
}

function collectLookupEntries(model: SubappaltiConcorrenzaView): { key: string; label: string; cf: string }[] {
  const entries: { key: string; label: string; cf: string }[] = [];
  const push = (key: string, label: string, cf: string) => {
    if (!cf || !/^[0-9]{11}$/.test(cf)) return;
    entries.push({ key, label, cf });
  };
  for (const impresa of model.imprese) push(impresa.codiceFiscale, impresa.nome, impresa.codiceFiscale);
  for (const coppia of model.coppie) {
    if (coppia.cfVincitore) push(`v-${coppia.cfVincitore}`, coppia.vincitore, coppia.cfVincitore);
    if (coppia.cfSubappaltatore) push(`s-${coppia.cfSubappaltatore}`, coppia.subappaltatore, coppia.cfSubappaltatore);
  }
  return entries;
}

/** Collega le denominazioni al ref pubblico op-######## quando l'indice nazionale consente un match univoco. */
export function buildSubappaltiPresentation(model: SubappaltiConcorrenzaView): SubappaltiConcorrenzaPresentation {
  const operatorHrefByKey: Record<string, string> = {};
  const cache = new Map<string, string | null>();

  for (const { key, label, cf } of collectLookupEntries(model)) {
    let ref = cache.get(cf);
    if (ref === undefined) {
      ref = resolveOperatorRef(label, cf);
      cache.set(cf, ref);
    }
    const href = ref ? anacOperatorPageHref(ref) : null;
    if (href) operatorHrefByKey[key] = href;
  }

  return { ...model, operatorHrefByKey };
}