import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const {
  normalizeSearchText,
  rankSearchDocuments,
  rankEntitySearchResults,
  searchGlobalLocalFallback,
  searchSiteDocuments,
} = await import("../src/lib/global-search.ts");

function document(overrides = {}) {
  return {
    id: "page:jesolo",
    href: "/jesolo",
    title: "Jesolo",
    context: "Pagine",
    type: "pagina",
    aliases: [],
    description: null,
    ...overrides,
  };
}

function entity(overrides = {}) {
  return {
    codiceIpa: "c_c388",
    denominazione: "COMUNE DI JESOLO",
    codiceFiscale: null,
    tipologia: "Comune",
    codiceCategoria: null,
    codiceNatura: null,
    codiceAteco: null,
    inLiquidazione: null,
    codiceMiur: null,
    codiceIstat: null,
    acronimo: null,
    responsabile: { nome: null, cognome: null, titolo: null },
    sede: {
      codiceComuneIstat: null,
      codiceCatastaleComune: null,
      cap: null,
      indirizzo: null,
    },
    email: [],
    sitoIstituzionale: null,
    social: { facebook: null, linkedin: null, twitter: null, youtube: null },
    dataAggiornamento: null,
    ...overrides,
  };
}

test("global search folds accents, case and punctuation into stable tokens", () => {
  assert.equal(normalizeSearchText("  Sanità — È già qui!  "), "sanita e gia qui");
  assert.equal(normalizeSearchText("Ministero_dell'Interno"), "ministero dell interno");
});

test("university and research spending is discoverable without entity-name aliases", () => {
  for (const query of ["università", "ricerca e innovazione", "stanziamenti universita"]) {
    assert.ok(searchSiteDocuments(query).some((result) => result.href === "/istruzione/universita-ricerca"));
  }
});

test("la ricerca trova il metodo del DVNS Index anche con il nome completo del link", () => {
  for (const query of ["Metodo del DVNS Index", "Metodo DVNS Index"]) {
    assert.equal(searchSiteDocuments(query)[0]?.href, "/dvns-index/metodo", query);
  }
});

test("la ricerca porta a DVNS Appalti e alle sue analisi", () => {
  for (const query of ["appalti", "DVNS Appalti", "appalti pubblici", "contratti pubblici", "codice CIG"]) {
    assert.equal(searchSiteDocuments(query)[0]?.href, "/appalti", query);
  }
  // The first result a reader sees, whichever group it sits in.
  const shown = searchGlobalLocalFallback({ query: "appalti", limit: 8 }).groups[0].results[0];
  assert.equal(shown.href, "/appalti");
  assert.equal(shown.title, "DVNS Appalti");
  for (const [query, href] of [
    ["affidamenti ripetuti", "/appalti/affidamenti-ripetuti"],
    ["indice di Herfindahl", "/appalti/concentrazione"],
    ["offerta unica", "/appalti/offerta-unica"],
    ["errori negli importi", "/appalti/importi-anomali"],
    ["metodo DVNS Appalti", "/appalti/metodo"],
    ["soglie affidamento diretto", "/appalti/procedure"],
  ]) assert.equal(searchSiteDocuments(query)[0]?.href, href, query);
  assert.equal(searchSiteDocuments("appalti senza gara")[0]?.href, "/appalti/senza-gara");
});

test("global search matches title words regardless of their order", () => {
  const results = searchSiteDocuments("pubblico debito");
  const debt = results.find((result) => result.href === "/debito");

  assert.ok(debt, "the public-debt page should be discoverable by reordered words");
  assert.equal(debt.match.reason, "title-tokens");
});

test("il calendario dei documenti è trovabile anche con le sigle sostituite", () => {
  for (const query of ["DEF", "NADEF", "DPFP", "ddl bilancio"]) {
    assert.ok(
      searchSiteDocuments(query).some((result) => result.href === "/fonti/calendario"),
      `calendario non trovato con ${query}`,
    );
  }
});

test("global search accepts incomplete tokens and the Jes prefix", () => {
  const results = rankSearchDocuments(
    [
      document({ id: "page:jesolo", href: "/jesolo", title: "Jesolo" }),
      document({
        id: "page:payments",
        href: "/pagamenti",
        title: "Pagamenti dei Comuni",
      }),
    ],
    "Jes",
  );

  assert.equal(results[0].href, "/jesolo");
  assert.equal(results[0].match.reason, "title-prefix");

  const incompleteTokens = rankSearchDocuments(
    [document({ id: "page:payments", href: "/pagamenti", title: "Pagamenti dei Comuni" })],
    "pag comun",
  );
  assert.equal(incompleteTokens[0].href, "/pagamenti");
  assert.equal(incompleteTokens[0].match.reason, "title-tokens");
});

test("global search folds accents while matching reordered incomplete tokens", () => {
  const results = rankSearchDocuments(
    [
      document({
        id: "page:venezia",
        href: "/venezia",
        title: "Città Metropolitana di Venezia",
      }),
    ],
    "metropolitana venezia",
  );

  assert.equal(results.length, 1);
  assert.equal(results[0].href, "/venezia");
  assert.equal(results[0].match.reason, "title-tokens");
});

test("light title typos are opt-in and labeled without broadening short queries", () => {
  const typo = rankSearchDocuments([document()], "Jesola");
  assert.equal(typo.length, 1);
  assert.equal(typo[0].match.reason, "title-fuzzy");

  const shortTypo = rankSearchDocuments([document()], "Jez");
  assert.equal(shortTypo.length, 0);
});

test("entity ranking returns Jesolo for a prefix, is accent-aware and deterministic", () => {
  const entities = [
    entity({ codiceIpa: "c_c388", denominazione: "COMUNE DI JESOLO" }),
    entity({ codiceIpa: "c_e388", denominazione: "COMUNE DI JESI" }),
    entity({
      codiceIpa: "c_v001",
      denominazione: "CITTÀ METROPOLITANA DI VENEZIA",
    }),
  ];

  const first = rankEntitySearchResults(entities, "Jes");
  const second = rankEntitySearchResults([...entities].reverse(), "Jes");
  assert.deepEqual(first.map((result) => result.title), ["Jesi", "Jesolo"]);
  assert.deepEqual(
    second.map((result) => result.title),
    first.map((result) => result.title),
  );
  assert.ok(first.some((result) => result.href === "/enti/c_c388"));

  const accented = rankEntitySearchResults(entities, "citta metropolitana venezia");
  assert.equal(accented.length, 1);
  assert.equal(accented[0].title, "CITTÀ METROPOLITANA DI VENEZIA");
});

test("city-name queries prefer the municipality over agencies and metropolitan cities", () => {
  const entities = [
    entity({
      codiceIpa: "agetpl",
      denominazione: "Agenzia del Trasporto Pubblico Locale del Bacino della Citta' Metropolitana di Milano",
      tipologia: "Pubbliche Amministrazioni",
    }),
    entity({
      codiceIpa: "cmmi",
      denominazione: "Citta' Metropolitana di Milano",
      tipologia: "Pubbliche Amministrazioni",
    }),
    entity({
      codiceIpa: "c_f205",
      denominazione: "COMUNE DI MILANO",
      tipologia: "Comune",
    }),
    entity({
      codiceIpa: "aspcb",
      denominazione: "ASP Citta' di Bologna",
      tipologia: "Pubbliche Amministrazioni",
    }),
    entity({
      codiceIpa: "c_a944",
      denominazione: "COMUNE DI BOLOGNA",
      tipologia: "Comune",
    }),
    entity({
      codiceIpa: "cmbo",
      denominazione: "Citta' Metropolitana di Bologna",
      tipologia: "Pubbliche Amministrazioni",
    }),
  ];

  const milano = rankEntitySearchResults(entities, "milano");
  assert.equal(milano[0].href, "/enti/c_f205");
  assert.equal(milano[0].title, "Milano");
  // Plain context for citizens: no registry jargon, no internal IPA code.
  assert.equal(milano[0].context, "Comune");
  assert.equal(milano[0].description, null);
  assert.equal(milano[1].href, "/enti/cmmi");
  assert.equal(milano[1].context, "Città metropolitana");
  assert.ok(milano.every((result) => !/c_f205|cmmi/.test(`${result.context} ${result.description ?? ""}`)));

  for (const query of ["città di milano", "citta di milano", "Comune di Milano"]) {
    const ranked = rankEntitySearchResults(entities, query);
    assert.equal(ranked[0]?.href, "/enti/c_f205", `query "${query}" should rank Comune di Milano first`);
    assert.equal(ranked[1]?.href, "/enti/cmmi", `query "${query}" should rank Città Metropolitana second`);
  }

  const bologna = rankEntitySearchResults(
    [
      ...entities,
      entity({
        codiceIpa: "c_a945",
        denominazione: "COMUNE DI BOLOGNANO",
        tipologia: "Comune",
      }),
    ],
    "bologna",
  );
  assert.equal(bologna[0].href, "/enti/c_a944");
  assert.equal(bologna[0].title, "Bologna");
  assert.equal(bologna[1].href, "/enti/cmbo");
});

test("ranking removes duplicate destinations for pages and entities", () => {
  const pageResults = rankSearchDocuments(
    [
      document({ id: "page:first", href: "/same", title: "Jesolo" }),
      document({ id: "page:second", href: "/same", title: "Jesolo" }),
    ],
    "jes",
  );
  assert.equal(pageResults.length, 1);
  assert.equal(new Set(pageResults.map((result) => result.href)).size, 1);

  const entityResults = rankEntitySearchResults(
    [entity(), entity({ codiceIpa: "c_c388", denominazione: "Comune di Jesolo" })],
    "jes",
  );
  assert.equal(entityResults.length, 1);
  assert.equal(new Set(entityResults.map((result) => result.href)).size, 1);
});

test("title matches outrank aliases and descriptions with an explicit reason", () => {
  const documents = [
    {
      id: "description",
      href: "/description",
      title: "Quadro nazionale",
      context: "Pagine",
      type: "pagina",
      aliases: [],
      description: "Pagamenti pubblici spiegati in modo semplice",
    },
    {
      id: "alias",
      href: "/alias",
      title: "Registro",
      context: "Pagine",
      type: "pagina",
      aliases: ["pagamenti pubblici"],
      description: null,
    },
    {
      id: "title",
      href: "/title",
      title: "Pagamenti pubblici",
      context: "Pagine",
      type: "pagina",
      aliases: [],
      description: null,
    },
  ];
  const results = rankSearchDocuments(documents, "pagamenti pubblici");

  assert.deepEqual(results.map((result) => result.id), ["title", "alias", "description"]);
  assert.equal(results[0].match.label, "Titolo esatto");
  assert.equal(results[1].match.label, "Alias o sinonimo");
  assert.equal(results[2].match.label, "Descrizione");
});

test("a one-letter typo in an alias is labelled fuzzy, an Italian word ending is not", () => {
  const documents = [
    { id: "checks", href: "/checks", title: "Registro", context: "Pagine", type: "pagina", aliases: ["cosa controllare"], description: null },
    { id: "health", href: "/health", title: "Quadro", context: "Pagine", type: "pagina", aliases: ["servizio sanitario"], description: null },
  ];
  assert.equal(rankSearchDocuments(documents, "costa")[0]?.match.reason, "alias-fuzzy");
  assert.equal(rankSearchDocuments(documents, "costa")[0]?.match.label, "Corrispondenza simile in un alias");
  assert.equal(rankSearchDocuments(documents, "sanitaria")[0]?.match.reason, "alias", "sanitaria/sanitario differ only in the ending");
  const others = [
    { id: "trend", href: "/trend", title: "Registro", context: "Pagine", type: "pagina", aliases: ["trend storico"], description: null },
    { id: "slug", href: "/slug", title: "Registro", context: "Pagine", type: "pagina", aliases: ["parti-atti"], description: null },
    { id: "both", href: "/both", title: "Registro", context: "Pagine", type: "pagina", aliases: ["sanitari", "sanitario"], description: null },
  ];
  assert.equal(rankSearchDocuments(others, "treno").find((result) => result.id === "trend")?.match.reason, "alias-fuzzy", "a consonant ending is not an inflection");
  assert.equal(rankSearchDocuments(others, "parto").find((result) => result.id === "slug")?.match.reason, "alias-fuzzy", "slug aliases are identifiers, not words");
  assert.equal(rankSearchDocuments(others, "sanitaria").find((result) => result.id === "both")?.match.reason, "alias", "alias order does not decide the reason");
});

test("site search has no duplicate destinations and exposes useful Italian aliases", () => {
  const results = searchSiteDocuments("consulenze");
  const hrefs = results.map((result) => result.href);

  assert.equal(new Set(hrefs).size, hrefs.length);
  assert.ok(results.some((result) => result.href === "/incarichi"));
  assert.ok(results.some((result) => result.href === "/spese/consulenze"));
  assert.ok(searchSiteDocuments("pnrr").some((result) => result.href === "/coesione"));
});

test("sport aliases stay discoverable without stealing city-name queries", () => {
  assert.ok(searchSiteDocuments("sport").some((result) => result.href === "/spese/sport"));
  assert.ok(searchSiteDocuments("simico").some((result) => result.href === "/spese/sport"));
  assert.ok(
    searchSiteDocuments("giochi del mediterraneo").some((result) => result.href === "/spese/sport"),
  );
  assert.equal(
    searchSiteDocuments("milano").some((result) => result.href === "/spese/sport"),
    false,
    "bare «milano» must not rank the Sport page via event aliases",
  );
  assert.equal(
    searchSiteDocuments("cortina").some((result) => result.href === "/spese/sport"),
    false,
    "bare «cortina» must not rank the Sport page via event aliases",
  );
});

test("municipal snapshot search finds major cities by keyword", async () => {
  process.env.DVNS_SOURCE_FETCH_USE_GLOBAL = "1";
  const { searchGlobal } = await import("../src/lib/global-search.ts");
  const fetchCalls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    fetchCalls.push(String(input));
    return new Response("blocked", { status: 500 });
  };

  try {
    const milano = await searchGlobal({ query: "milano", limit: 8 });
    assert.equal(milano.entitiesAvailable, false);
    assert.ok(
      milano.groups.some((group) =>
        group.results.some((result) => normalizeSearchText(result.title).includes("milano")),
      ),
      "Milano should be discoverable from the committed municipal snapshot",
    );

    const bologna = await searchGlobal({ query: "bologna", limit: 8 });
    assert.ok(
      bologna.groups.some((group) =>
        group.results.some((result) => normalizeSearchText(result.title).includes("bologna")),
      ),
      "Bologna should be discoverable from the committed municipal snapshot",
    );
    // One IPA SQL attempt per query; 5xx must not open the full-text adapter.
    assert.equal(fetchCalls.length, 2);
    assert.ok(fetchCalls.every((url) => url.includes("datastore_search_sql")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("distribution indicators lead to the inequality page", () => {
  for (const query of ["gini", "S80 S20", "distribuzione dei redditi"]) {
    assert.ok(searchSiteDocuments(query).some((result) => result.href === "/disuguaglianza"), query);
  }
});


test("caller-owned search documents reflect title and alias changes between queries", () => {
  const record = document({ title: "Sanità", aliases: ["ospedali"] });
  assert.equal(rankSearchDocuments([record], "sanita")[0].match.reason, "title-exact");
  record.title = "Istruzione";
  record.aliases[0] = "scuole";
  assert.deepEqual(rankSearchDocuments([record], "sanita"), []);
  assert.deepEqual(rankSearchDocuments([record], "ospedali"), []);
  assert.equal(rankSearchDocuments([record], "scuole")[0].title, "Istruzione");
});

test("current IPA records reflect a changed name and entity kind on the next ranking", () => {
  const record = entity({ denominazione: "COMUNE DI MILANO" });
  assert.equal(rankEntitySearchResults([record], "Milano")[0].context, "Comune");
  record.denominazione = "Città Metropolitana di Bologna";
  record.tipologia = "Città Metropolitana";
  assert.deepEqual(rankEntitySearchResults([record], "Milano"), []);
  const result = rankEntitySearchResults([record], "Bologna")[0];
  assert.equal(result.title, "Città Metropolitana di Bologna");
  assert.equal(result.context, "Città metropolitana");
});

test("a word of the site finds its page before the towns whose name looks like it", () => {
  const found = (query) => searchGlobalLocalFallback({ query, limit: 8 }).groups.flatMap((group) => group.results.map((result) => result.href));
  for (const [query, href] of [
    ["sanità", "/spese/sanita"], ["fonti", "/fonti"], ["camera", "/parlamento"], ["gare", "/appalti"],
    ["enti", "/enti"], ["saldo", "/territori/fisco"], ["istituzioni", "/istituzioni"], ["economia", "/economia"],
  ]) assert.ok(found(query).includes(href), `${query}: ${found(query).join(" ")}`);
  assert.equal(found("sanità")[0], "/spese/sanita");
  assert.equal(found("Città di Castello")[0], "/enti/c_c745");
  // A town typed in full, in part or with a typo still comes up.
  for (const query of ["Cuneo", "cune", "Milanp", "Canosa Sannita", "gosal", "Reggio"]) {
    assert.ok(searchGlobalLocalFallback({ query, limit: 8 }).groups.some((group) => group.type === "ente"), query);
  }
});

test("a whole question finds the pages of its words", () => {
  const found = (query) => searchGlobalLocalFallback({ query, limit: 8 }).groups.flatMap((group) => group.results.map((result) => result.href));
  for (const [query, href] of [
    ["quanto costa la sanità", "/spese/sanita"], ["stipendi dei parlamentari", "/parlamento/indennita"], ["spesa per la difesa", "/spese/difesa"],
    ["sanità Lombardia", "/spese/sanita"], ["autobus Roma", "/mappe/mobilita"], ["otto per mille", "/studi/otto-e-due-per-mille"],
    ["liste di attesa", "/spese/sanita"], ["errori nelle leggi", "/dvns-law"], ["disoccupazione", "/governi/domande"],
    ["quanto spende lo stato per le pensioni", "/spese/pensioni"], ["stato pensioni", "/spese/pensioni"],
  ]) assert.ok(found(query).includes(href), `${query}: ${found(query).join(" ")}`);
  assert.ok(found("sanità Cuneo").includes("/enti/c_d205"), "the town named in the question comes up too");
  assert.deepEqual(found("xqzt wkvy"), []);
  const question = searchGlobalLocalFallback({ query: "quanto spende lo stato per le pensioni", limit: 8 });
  const shown = question.groups.flatMap((group) => group.results).length;
  assert.ok(shown <= 8 && question.total >= shown, `${shown} shown of ${question.total}`);
});
