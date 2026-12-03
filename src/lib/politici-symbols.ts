export type PartySymbol = {
  family: string;
  label: string;
  /** Official file the copy was made from: kept for provenance, never fetched at request time. */
  assetUrl: string;
  /** Committed copy in public/, at most 256 px, served as a static file. */
  localPath: `/politici-simboli/${string}.png`;
  sha256: string;
  bytes: number;
  /** The official file as downloaded on SYMBOLS_COPIED_DATE, before resizing. */
  original: { sha256: string; bytes: number };
  sourceUrl: string;
  credit: string;
  version: string;
};

/** Identification assets, not party membership data or AGPL-licensed artwork. */
export const PARTY_SYMBOLS: readonly PartySymbol[] = [
  { family: "alleanza-verdi-sinistra", label: "Alleanza Verdi e Sinistra", assetUrl: "https://verdisinistra.it/wp-content/uploads/2022/08/AVS-Simbolo.png", sourceUrl: "https://verdisinistra.it/materiali/", credit: "Alleanza Verdi e Sinistra", version: "Materiali 2022", localPath: "/politici-simboli/alleanza-verdi-sinistra.png", sha256: "8f52b56d4fef892d57ddeba94fa1b4b5e64e7a02c01e37900ff1a1faac23149a", bytes: 57136, original: { sha256: "c0e2dc3351f360b3f1ec1613df0965f47de580919f2efd72d2e67cd722b2f32b", bytes: 65542 } },
  { family: "azione", label: "Azione", assetUrl: "https://upload.wikimedia.org/wikipedia/commons/1/1f/Azione_logo.png", sourceUrl: "https://commons.wikimedia.org/wiki/File:Azione_logo.png", credit: "Azione; archivio Wikimedia Commons", version: "Logotipo 2019, file 2020", localPath: "/politici-simboli/azione.png", sha256: "3d731e808c6736b659a0e0da79db5ec5d18190be7839ba49804f7bb06d777852", bytes: 13669, original: { sha256: "b4253421d19227d109dd22b31f37f7a4325d5b186c496961be0827b90cbfe516", bytes: 64624 } },
  { family: "fratelli-italia", label: "Fratelli d’Italia", assetUrl: "https://www.fratelli-italia.it/wp-content/uploads/2023/10/fdi-LOGO-PNG.png", sourceUrl: "https://www.fratelli-italia.it/logo/", credit: "Fratelli d’Italia", version: "Simbolo senza nome del candidato, file 2023", localPath: "/politici-simboli/fratelli-italia.png", sha256: "14dd8ed1327ad8bb92ee55c3a459fbac50b988664e9c33265dc181d188435e39", bytes: 43052, original: { sha256: "cbc5c4475e04b0e3a9fbeece6ffbb964b47f9b9faad83a6c5ca0d1d477adda56", bytes: 135084 } },
  { family: "italia-viva", label: "Italia Viva", assetUrl: "https://d3n8a8pro7vhmx.cloudfront.net/comitaticivici/pages/1570/attachments/original/1572013417/italiaviva-simbolo_elettorale-RGB.jpg", sourceUrl: "https://www.italiaviva.it/logoufficiale", credit: "Italia Viva", version: "Simbolo elettorale 2019", localPath: "/politici-simboli/italia-viva.png", sha256: "c60ea9e0ab5f8c315e02d6df481a5acddae380e49aa8bae83bf4e95527bcb2c7", bytes: 22245, original: { sha256: "586f04c9d79564d9dd5dc799b9ee13fdd0d45dd6d96ceab7bc14b02db6f92727", bytes: 995434 } },
  { family: "lega", label: "Lega", assetUrl: "https://legaonline.it/wp-content/uploads/sites/4/2022/09/logo-lega-header.png", sourceUrl: "https://legaonline.it/", credit: "Lega per Salvini Premier", version: "File 2022, pubblicato nel sito ufficiale", localPath: "/politici-simboli/lega.png", sha256: "23a72e5f7d5d9a8a02abb537fda43f0a2d524c0a0db728887c57d50488c46fd2", bytes: 24359, original: { sha256: "af363325e38bccfe9e19eaa6e0ce516637846f797679ec52637c2a3c178b1879", bytes: 19463 } },
  { family: "movimento-5-stelle", label: "MoVimento 5 Stelle", assetUrl: "https://www.movimento5stelle.eu/wp-content/uploads/2021/07/Logo-M5S-2050.png", sourceUrl: "https://www.movimento5stelle.eu/", credit: "MoVimento 5 Stelle", version: "Simbolo 2050, file 2021", localPath: "/politici-simboli/movimento-5-stelle.png", sha256: "969093e1c2161b4c484045e2cbf77238b0b9e17e7aa6f082a04c680e815ddfe4", bytes: 38186, original: { sha256: "31eaf8686b8eff6b3c6941e26d8e82a7d58d6e97a946beed3618d31c76d0d324", bytes: 66150 } },
  { family: "partito-democratico", label: "Partito Democratico", assetUrl: "https://thumb.wikimedia.org/wikipedia/it/thumb/d/d0/Partito_Democratico_-_Logo_elettorale.svg/250px-Partito_Democratico_-_Logo_elettorale.svg.png", sourceUrl: "https://it.wikipedia.org/wiki/File:Partito_Democratico_-_Logo_elettorale.svg", credit: "Nicola Storto / Associazione Partito Democratico; archivio Wikipedia", version: "Simbolo elettorale 2007", localPath: "/politici-simboli/partito-democratico.png", sha256: "b52a2dc1e5b42e28067cc3f80ce0ff08f035b16cbb2ed71d6e3bd1a095318bea", bytes: 17366, original: { sha256: "2206f4f3852a4822d40be10f1956e4b1bb694d315cfb071689b3a62a90ecbdca", bytes: 17578 } },
];

export const SYMBOLS_OBSERVED_DATE = "2026-09-18";
/**
 * The party sites answer intermittently (fratelli-italia.it returned 502 on 2 December 2026):
 * the copies below were made that day from the official files and resized for a 28 px badge.
 */
export const SYMBOLS_COPIED_DATE = "2026-12-02";

export function partySymbol(family: string | null | undefined): PartySymbol | null {
  return PARTY_SYMBOLS.find((symbol) => symbol.family === family) ?? null;
}
