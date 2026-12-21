import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const {
  municipalityFromSlug,
  municipalityTerritoryPath,
  regionNameFromSlug,
  regionTerritoryPath,
  territoriLegacyRedirectPath,
  territorySlug,
} = await import("../src/lib/territory-slugs.ts");

test("territorySlug normalizza accenti e spazi", () => {
  assert.equal(territorySlug("Calabria"), "calabria");
  assert.equal(territorySlug("Emilia-Romagna"), "emilia-romagna");
  assert.equal(territorySlug("Valle d'Aosta/Vallée d'Aoste"), "valle-daosta-vallee-daoste");
});

test("regionNameFromSlug risolve le regioni ISTAT", () => {
  assert.equal(regionNameFromSlug("calabria"), "Calabria");
  assert.equal(regionNameFromSlug("lazio"), "Lazio");
  assert.equal(regionNameFromSlug("confronto"), null);
  assert.equal(regionNameFromSlug("regione-inventata"), null);
});

test("redirect legacy regione verso path pulito preservando anno", () => {
  assert.equal(
    territoriLegacyRedirectPath({ regione: "Calabria", anno: "2025", misura: "totale" }),
    "/territori/calabria?anno=2025&misura=totale",
  );
});

test("redirect legacy comune verso path regione/comune", () => {
  const target = territoriLegacyRedirectPath({
    comune: "Cosenza",
    comune_regione: "Calabria",
    anno: "2025",
  });
  assert.equal(target, "/territori/calabria/cosenza?anno=2025");
});

test("municipalityFromSlug risolve un comune noto nel perimetro SIOPE", () => {
  const region = "Calabria";
  const municipality = municipalityFromSlug(2026, region, "cosenza");
  assert.ok(municipality);
  assert.equal(municipalityTerritoryPath(region, municipality.name), "/territori/calabria/cosenza");
  assert.equal(regionTerritoryPath(region), "/territori/calabria");
});