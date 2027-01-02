# Third-party data notices

The AGPL-3.0 license in `LICENSE` applies to the project code, with optional
commercial terms described in `COMMERCIAL.md`. Embedded or linked datasets keep
their original licenses and attribution requirements.

## Ex Ilva plant model

- **Work:** `public/mappe/ilva/stabilimento.json`, outlines and 3D volumes of the
  Taranto steelworks and its surroundings;
- **Publishers:** OpenStreetMap contributors (outlines); Ministero dell'Ambiente
  e della Sicurezza Energetica, Piano straordinario di telerilevamento (heights,
  LiDAR survey 2008–2010); prepared by the ilva-timeline project;
- **Sources:** https://www.openstreetmap.org/copyright,
  https://gn.mase.gov.it/portale/distribuzione-dati-pst and
  https://github.com/LeandroLP23/ilva-timeline;
- **Licenses:** the file is a database derived from OpenStreetMap and is available
  under the Open Database License 1.0,
  https://opendatacommons.org/licenses/odbl/1-0/; the LiDAR survey is CC BY 4.0,
  https://creativecommons.org/licenses/by/4.0/;
- **Changes:** only the fields drawn or described by the map are kept and coordinates are
  rounded to five decimals.

Attribution: `© OpenStreetMap contributors (ODbL); LiDAR MASE (CC BY 4.0); ilva-timeline.`

## Consip participation and awardee data 2024–2026

- **Works:** annual Consip `Partecipazioni` records projected as the three
  awardee datasets `consip-winners-2024`, `consip-winners-2025` and
  `consip-winners-2026`;
- **Publisher:** Consip S.p.A.;
- **Source:** https://dati.consip.it/dataset/dataset-partecipazioni;
- **License:** Creative Commons Attribution 4.0 International (CC BY 4.0),
  https://creativecommons.org/licenses/by/4.0/;
- **Changes:** the selected annual rows are normalized into the common public
  JSONL contract; initiative, lot, instrument, participation form, role and
  award date remain distinct fields.

Attribution: `Consip S.p.A., dataset Partecipazioni 2024–2026, CC BY 4.0. Adapted by DoveVannoINostriSoldi.`

## Consip orders for software licences 2024–2026

- **Works:** `ordini-convenzione-2024/2025/2026.csv` and
  `ordini-mepa-2024/2025/2026.csv`;
- **Publisher:** Consip S.p.A.;
- **Sources:** https://dati.consip.it/dataset/dataset-ordini-diretti-di-acquisto-in-convenzione and https://dati.consip.it/dataset/dataset-ordini-diretti-di-acquisto-sul-mepa;
- **License:** Creative Commons Attribution 4.0 International (CC BY 4.0),
  https://creativecommons.org/licenses/by/4.0/;
- **Changes:** only the software licence conventions and the MePA licence
  categories are kept; amounts are aggregated by year, vendor (read from the
  lot name), convention and administration type, in integer cents.

Attribution: `Consip S.p.A., ordini in convenzione e sul MePA 2024–2026, CC BY 4.0. Adapted by DoveVannoINostriSoldi.`

## RGS State accounts for consulting, 2024–2025

- **Works:** `2024/2025 - Rendiconto Pubblicato Elaborabile Spese - Piano di gestione`;
- **Publisher:** Ragioneria Generale dello Stato, Data Warehouse RGS;
- **Sources:** https://bdap-opendata.rgs.mef.gov.it/content/2024-rendiconto-pubblicato-elaborabile-spese-piano-di-gestione and https://bdap-opendata.rgs.mef.gov.it/content/2025-rendiconto-pubblicato-elaborabile-spese-piano-di-gestione;
- **License:** Creative Commons Attribution 3.0 (CC BY 3.0), as linked by
  each resource landing page;
- **Changes:** the official rows classified as consulting/analysis/studies or
  coordinated and continuous collaboration are selected; amounts are stored
  as integer cents and the accounting dimensions remain separate.

Attribution: `Ragioneria Generale dello Stato, Rendiconto Pubblicato Elaborabile Spese 2024–2025, CC BY 3.0. Adapted by DoveVannoINostriSoldi.`

## Italia Domani PNRR childcare data

- **Works:** `PNRR_Progetti.csv`, `PNRR_Localizzazione.csv`, `PNRR_Gare.csv` and `PNRR_Aggiudicatari_Gare.csv`, filtered to submeasure `M4C1I1.01.00`;
- **Publisher:** Presidenza del Consiglio dei Ministri, Italia Domani;
- **Source:** https://www.italiadomani.gov.it/content/sogei-ng/it/it/catalogo-open-data.html;
- **License:** Creative Commons Attribution 4.0 International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/;
- **Changes:** the four official CSVs were filtered by exact submeasure code, monetary amounts were converted to integer cents, dates were normalized, and rows were linked by CUP, CIG and procedure identifiers. Missing links remain explicit.

Attribution: `Italia Domani, dati di attuazione del PNRR, submisura M4C1I1.01.00, CC BY 4.0. Adapted by DoveVannoINostriSoldi.`

## MEF municipal IRPEF data 2024

- **Work:** `Redditi e principali variabili IRPEF su base comunale`, anno d'imposta 2024, dichiarazioni 2025;
- **Publisher:** Ministero dell'Economia e delle Finanze, Dipartimento delle Finanze;
- **Source:** https://www1.finanze.gov.it/finanze/analisi_stat/public/index.php?opendata=yes;
- **License:** Creative Commons Attribution 3.0 (CC BY 3.0), as stated in the official methodology;
- **Changes:** selected declaration variables were converted from integer euro to integer cents; privacy-suppressed cells remain null; municipality values were aggregated to provinces and regions with the unassigned source row kept separate.

Attribution: `MEF – Dipartimento delle Finanze. Redditi e principali variabili IRPEF su base comunale, anno d'imposta 2024. CC BY 3.0. Adapted by DoveVannoINostriSoldi.`

## ISTAT administrative boundaries

`src/data/generated/italy-regions.ts` is an adapted, simplified representation of:

- **Work:** Confini delle unità amministrative a fini statistici al 1 gennaio 2026, versione generalizzata;
- **Publisher:** Istituto Nazionale di Statistica (ISTAT);
- **Source:** https://www.istat.it/storage/cartografia/confini_amministrativi/generalizzati/2026/Limiti01012026_g.zip;
- **License:** Creative Commons Attribution 4.0 International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/;
- **Changes:** regional geometries were simplified and projected to static SVG paths by DoveVannoINostriSoldi; names and ISTAT region codes were preserved.

Attribution: `© Istituto Nazionale di Statistica (ISTAT), 2026. CC BY 4.0. Adapted by DoveVannoINostriSoldi.`

## ISTAT codes of the Sardinian administrative units

`tests/fixtures/istat-sardegna-codici-2026/` keeps the official archive unchanged;
`src/data/generated/istat-sardegna-codici-2026.json` is derived from it:

- **Work:** Elenco dei codici e delle denominazioni delle unità amministrative della Sardegna, in vigore dal 1° gennaio 2026;
- **Publisher:** Istituto Nazionale di Statistica (ISTAT);
- **Source:** https://www.istat.it/wp-content/uploads/2024/09/Codici-statistici-e-denominazioni-delle-unita-amministrative-della-Sardegna.zip;
- **License:** Creative Commons Attribution 4.0 International (CC BY 4.0), https://www.istat.it/note-legali/;
- **Changes:** only the municipal rows of the CSV were kept, as new code, previous code, name, new and previous province code; province names were dropped.

Attribution: `© Istituto Nazionale di Statistica (ISTAT), 2025. CC BY 4.0. Adapted by DoveVannoINostriSoldi.`

## OpenCivitas municipal data

- **Work:** Comuni, servizi totali, indicatori e determinanti 2022;
- **Publisher:** OpenCivitas, a Sogei project;
- **Source:** https://www.opencivitas.it/portale/w/2022-comuni-servizi-totali-indicatori-e-determinanti;
- **License:** Creative Commons Attribution 4.0 International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/;
- **Changes:** selected measures were normalized to integer cents and basis points, joined to official municipality metadata by ISTAT code, and supplied with derived differences and validation warnings.

Attribution: `OpenCivitas, Comuni - Servizi totali - Indicatori e determinanti 2022, CC BY 4.0. Adapted by DoveVannoINostriSoldi.`

## Consulenti Pubblici

- **Work:** national appointment statistics published through Consulenti Pubblici;
- **Publisher:** Dipartimento della Funzione Pubblica;
- **Source:** https://consulentipubblici.dfp.gov.it/progetto;
- **Reuse terms:** https://www.perlapa.gov.it/cd-note-legali.html;
- **Changes:** annual statistics were normalized, amounts were converted to integer cents, and source meanings and current-year limits were preserved.

Attribution: `Consulenti Pubblici, Dipartimento della Funzione Pubblica. Data adapted by DoveVannoINostriSoldi under the source reuse terms.`

## ANAC CIG 2025

- **Work:** twelve monthly CIG distributions for reference year 2025;
- **Publisher:** Autorità Nazionale Anticorruzione (ANAC);
- **Source:** https://dati.anticorruzione.it/opendata/dataset/cig-2025;
- **License:** Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0), https://creativecommons.org/licenses/by-sa/4.0/;
- **Changes:** the official monthly files were independently counted and reconciled into aggregate coverage and screening statistics; source URLs, sizes, modification dates and SHA-256 hashes are retained.

Attribution: `Autorità Nazionale Anticorruzione, CIG 2025, CC BY-SA 4.0. Aggregate analysis by DoveVannoINostriSoldi.`

## INPS civil-invalidity documents

- **Works:** official INPS annual accounts, management report material and statistical analysis listed in `src/data/generated/inps-civil-invalidity.json`;
- **Publisher:** Istituto Nazionale della Previdenza Sociale (INPS) and its Consiglio di Indirizzo e Vigilanza where indicated;
- **Source:** https://www.inps.it/it/it/dati-e-bilanci.html and the document-specific official URLs stored in the snapshot;
- **Reuse terms:** verify the terms applying to each institutional document before redistribution; the project does not present these documents as an IODL-licensed open dataset;
- **Changes:** selected national expenditure, benefit-stock and regional new-pension figures were transcribed into a reconciled structured snapshot. Measures with different scopes remain separate and no individual or medical data are included.

Attribution: `INPS institutional documents. Selected aggregate figures normalized by DoveVannoINostriSoldi; document-specific reuse terms apply.`

## OpenBDAP SSN Conto Economico 2024

- **Work:** `spd_ssn_cce_elb_voccn_01_2024`, `2024 - Modello di rilevazione del Conto Economico degli enti del SSN`;
- **Publisher:** Ragioneria Generale dello Stato, Data Warehouse RGS;
- **Source:** [entity landing](https://bdap-opendata.rgs.mef.gov.it/content/2024-modello-di-rilevazione-del-conto-economico-degli-enti-del-ssn), [national landing](https://bdap-opendata.rgs.mef.gov.it/content/2024-modello-di-rilevazione-del-conto-economico-degli-enti-del-ssn-livello-nazionale), [regional landing](https://bdap-opendata.rgs.mef.gov.it/content/2024-modello-di-rilevazione-del-conto-economico-degli-enti-del-ssn-livello-regionale), and [package metadata](https://bdap-opendata.rgs.mef.gov.it/SpodCkanApi/api/3/action/package_show?id=94083af2-a542-482d-8ad6-5877d04cd1ca);
- **License:** Creative Commons Attribution, catalog license identifier `cc-by`; the official metadata page links to [CC BY 3.0 Unported](https://creativecommons.org/licenses/by/3.0/);
- **Changes:** the three official inputs are validated against the source lock, amounts are converted from decimal euros to integer cents, and the national and regional aggregates remain separate from the 232-entity detail. The 21 entity rows with `codeSsn=999` are used only for anti-double-count reconciliation. The source nomenclature is preserved; “gettonisti” and “cooperative” are not inferred categories.

Attribution: `Ragioneria Generale dello Stato, Data Warehouse RGS. Conto Economico degli enti del SSN 2024, catalog license cc-by. Adapted by DoveVannoINostriSoldi.`

## Conti Pubblici Territoriali regional accounts

- **Works:** `EN_PA_CEMACRO` and `SP_PA_CEMACRO`, consolidated Public Administration revenue and expenditure series for 2000-2023;
- **Publisher:** Dipartimento per le Politiche di Coesione e per il Sud, Sistema Conti Pubblici Territoriali;
- **Source:** https://politichecoesione.governo.it/it/politica-di-coesione/misurazione-valutazione-e-trasparenza/la-misurazione-delle-politiche-di-coesione/conti-pubblici-territoriali-cpt/i-dati/catalogo-open-cpt/;
- **Reuse terms:** verify the license shown on each catalog resource; the general website terms do not override a resource-specific indication;
- **Changes:** matching revenue and expenditure totals were normalized to integer euro cents and combined as a territorial accounting balance. The balance is not presented as a fiscal residual.

Attribution: `Sistema Conti Pubblici Territoriali, consolidated PA revenue and expenditure 2000-2023. Adapted by DoveVannoINostriSoldi under the resource-specific terms.`

## ISTAT population at 31 December 2023

- **Work:** `Censimento e dinamica della popolazione - Anno 2023`;
- **Publisher:** Istituto Nazionale di Statistica (ISTAT);
- **Source:** https://www.istat.it/wp-content/uploads/2024/12/CENSIMENTO-E-DINAMICA-DELLA-POPOLAZIONE-2023.pdf;
- **Reuse terms:** verify the conditions applying to the specific document before redistribution;
- **Changes:** the 21 regional and autonomous-province population values were manually normalized, fingerprinted and used only as 2023 per-capita denominators for the CPT snapshot.

Attribution: `Istituto Nazionale di Statistica, Censimento e dinamica della popolazione 2023. Selected aggregate values normalized by DoveVannoINostriSoldi; source-specific reuse terms apply.`

## Banca d'Italia public-debt data

- **Works:** BDS cubes `TCCE0125`, `TCCE0175`, `TCCE0200` and `TCCE0325`;
- **Publisher:** Banca d'Italia;
- **Source:** https://www.bancaditalia.it/pubblicazioni/finanza-pubblica/index.html;
- **Reuse terms:** https://www.bancaditalia.it/statistiche/condizioni-utilizzo/;
- **Accessed:** 2026-08-24 (snapshot timestamp retained in `src/data/generated/public-debt.json`);
- **Changes:** selected monthly series are converted from millions of euro to integer cents and reconciled into stock, flows, holders and residual maturity. The conversion preserves the published value but does not add cent-level measurement precision.

Attribution: `Banca d'Italia, Finanza pubblica: fabbisogno e debito. Selected series adapted by DoveVannoINostriSoldi under the source terms.`

## Eurostat government aggregates

- **Work:** `gov_10a_main`, items `D41PAY` and `TE`, Italy;
- **Publisher:** Eurostat;
- **Source:** https://ec.europa.eu/eurostat/databrowser/view/gov_10a_main/default/table?lang=en;
- **Reuse terms:** https://ec.europa.eu/eurostat/web/main/help/copyright-notice;
- **Accessed:** 2026-08-24 (snapshot timestamp retained in `src/data/generated/public-debt.json`);
- **Changes:** five annual observations are converted from millions of euro to integer cents; the conversion does not add cent-level measurement precision and the interest share is derived with half-up rounding.

Attribution: `Eurostat, Government revenue, expenditure and main aggregates. Data adapted by DoveVannoINostriSoldi.`

## Atlante Imprese Italia aggregate data

- **Works:** stock of active enterprises, active employees and local units, and production-value bands;
- **Publisher:** Camera di Commercio delle Marche, using InfoCamere data;
- **Sources:** [active enterprises](https://opendata.marche.camcom.it/data/Stock-Imprese-Attive-Italia.json), [employees and active local units](https://opendata.marche.camcom.it/data/2026-Q2-Addetti-Localizzazioni-Attive-Italia.csv), and [production-value bands](https://opendata.marche.camcom.it/data/Stock-Imprese-Attive-Italia-Valore-Produzione.json);
- **License:** CC BY 4.0 as declared by the source pages;
- **Changes:** JSON-stat and CSV releases are normalized to aggregate region × ATECO 2025 observations. Every workforce CSV row is a distinct observed ATECO bucket, so all rows (including more-specific classes and subcategories) are summed to the region × section grain; source-empty cells remain null. Production values remain bands. No names, company identifiers, addresses or exact turnover are included. Workforce addetti are active social-security positions from the preceding quarter, not a territorial employment level and not directly comparable with ISTAT/ASIA.

Attribution: `Camera di Commercio delle Marche / InfoCamere, aggregate enterprise data, CC BY 4.0. Adapted by DoveVannoINostriSoldi.`

## ISTAT enterprise turnover data 2024 (Frame Territoriale Anticipato)

- **Work:** `Stima anticipata dei dati economici delle imprese a livello territoriale - Il Registro Frame Territoriale Anticipato - Anno 2024` (Tavola 1 e Tavola 2);
- **Publisher:** Istituto Nazionale di Statistica (ISTAT);
- **Source:** https://www.istat.it/wp-content/uploads/2026/03/Tavole20marzo2026.zip, landing page https://www.istat.it/tavole-di-dati/stima-anticipata-dei-dati-economici-delle-imprese-a-livello-territoriale-il-registro-frame-territoriale-anticipato-anno-2024/; verified archive: 393392 bytes, SHA-256 `d774bcd5862467aa0a7529b8b972f3fd80f85f14f7993aaf355362596960ad04`;
- **License:** Creative Commons Attribution 4.0 International (CC BY 4.0), https://www.istat.it/dati/open-data/;
- **Changes:** official release tables are extracted and normalized into structured aggregate regional observations and macro-sectors (`ALL`, `INDUSTRIA`, `SERVIZI`) classified under ATECO 2007 agg. 2022. Monetary amounts remain in thousands of euro. Total and macro-sector tables are published separately; small differences between their sums and the total are preserved and may reflect source rounding. The dataset covers local units of enterprises with at least 1 employee (Frame Territoriale Anticipato) and is not the complete universe of active business seats. No company names, identifiers, tax codes, VAT numbers or nominal turnovers are included.

Attribution: `© Istituto Nazionale di Statistica (ISTAT), Stima anticipata dei dati economici delle imprese a livello territoriale - Anno 2024, CC BY 4.0. Adapted by DoveVannoINostriSoldi.`

## DVNS Appalti 2025

- **Works:** ANAC Banca Dati Nazionale dei Contratti Pubblici (BDNCP) datasets `CIG 2025`, `Aggiudicazioni` and `Aggiudicatari`; IndicePA `Enti`; ISTAT `Codici dei comuni, delle province e delle regioni`; TED contract award notices, used only for the single-bid indicators;
- **Publishers:** Autorità Nazionale Anticorruzione (ANAC); Agenzia per l'Italia Digitale (AgID); Istituto Nazionale di Statistica (ISTAT); Publications Office of the European Union;
- **Sources:** https://dati.anticorruzione.it/opendata/dataset, https://indicepa.gov.it/ipa-dati/, https://www.istat.it/classificazione/codici-dei-comuni-delle-province-e-delle-regioni/ and https://ted.europa.eu/it/;
- **Licenses:** ANAC data under Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0), https://creativecommons.org/licenses/by-sa/4.0/, which requires attribution and sharing adaptations under the same license; IndicePA and ISTAT data under Creative Commons Attribution 4.0 International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/; TED notices reused with attribution under Commission Decision 2011/833/EU, https://ted.europa.eu/it/legal-notice;
- **Changes:** procedures, awards and awardees were joined by CIG and linked to public bodies and municipalities; procedures were grouped into classes, implausible amounts were flagged and left out of the cleaned totals, and totals by supplier, public body, sector, region and month were computed. Suppliers are identified by an opaque reference and their public name. The single-bid indicators are reused from the competition study at `/appalti/concorrenza`.

Attribution: `Autorità Nazionale Anticorruzione, BDNCP 2025, CC BY-SA 4.0; AgID, IndicePA, CC BY 4.0; ISTAT, CC BY 4.0; © European Union, TED. Adapted by DoveVannoINostriSoldi; adaptations of ANAC data are shared under CC BY-SA 4.0.`
