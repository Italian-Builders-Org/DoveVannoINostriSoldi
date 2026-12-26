import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function source(path) {
  return readFile(new URL(path, import.meta.url), "utf8");
}

test("the Swiss border IRPEF note cites the ratified 2020 agreement and the official list", async () => {
  const [copy, component, dossier, irpefPage, realEstate, doc, artifact] = await Promise.all([
    source("../src/lib/mef-irpef-swiss-border-note.ts"),
    source("../src/components/mef-irpef-swiss-border-note.tsx"),
    source("../src/app/comuni/comuni-dossier.tsx"),
    source("../src/app/territori/irpef/page.tsx"),
    source("../src/components/real-estate-map.tsx"),
    source("../docs/MEF_IRPEF_COMUNALE.md"),
    source("../src/data/generated/mef-swiss-border-municipalities-2024.json"),
  ]);

  assert.match(copy, /23 dicembre 2020/);
  assert.match(copy, /Fascia di confine con la Svizzera/);
  assert.match(copy, /gazzettaufficiale\.it\/eli\/id\/2023\/06\/30\/23G00087\/SG/);
  // The client-safe copy repeats the list URL: it must stay the one pinned in the snapshot.
  const listUrl = copy.match(/MEF_IRPEF_SWISS_BORDER_LIST_URL =\s*"([^"]+)"/)[1];
  assert.equal(listUrl, JSON.parse(artifact).source.url);
  assert.match(component, /MEF_IRPEF_SWISS_BORDER_NOTE_TITLE/);
  // #869 phase 2: the municipality note only where the flag is true, not on every dossier.
  assert.match(dossier, /swissBorderZone \? \(\s*<MefIrpefSwissBorderNote/);
  assert.match(irpefPage, /swissBorderZone \? \(\s*<MefIrpefSwissBorderFlag/);
  assert.match(realEstate, /entry\.swissBorder/);
  assert.match(doc, /Frontalieri e fascia di confine con la Svizzera/);
  assert.match(doc, /Allegato B/);
});
