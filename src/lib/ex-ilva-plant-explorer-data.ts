import { PLANT_EVENTS } from "@/lib/ex-ilva-events";

export const MAP_FIRST_YEAR = 1955;
/** The study covers these years: outside them an empty amount means nothing about the money. */
export const STUDY_FIRST_YEAR = 2012;

export const HISTORY = {
  label: "Linkiesta, 2012",
  url: "https://www.linkiesta.it/2012/08/la-barbarica-industrializzazione-dellilva-secondo-cederna/",
};

export const ERAS = [
  { from: 1955, short: "Campi" },
  { from: 1960, short: "Cantiere" },
  { from: 1965, short: "Italsider, pubblica" },
  { from: 1995, short: "Riva" },
  { from: 2013, short: "Commissari" },
  { from: 2018, short: "Mittal" },
  { from: 2021, short: "Acc. d'Italia" },
  { from: 2024, short: "Commissari" },
] as const;

/** Years in which the model or the study changes: the other years are compressed. */
export const KEY_YEARS = new Set([
  1955,
  1960,
  1964,
  1965,
  1973,
  1974,
  1975,
  1980,
  1995,
  ...Array.from({ length: 15 }, (_, i) => 2012 + i),
]);

export const EVENT_MARKS = PLANT_EVENTS.map((e) => e.year);
export const EVENT_YEARS = [...new Set(EVENT_MARKS)];
export const TICKS = [1955, 1965, 1975, 1995, 2012, 2015, 2018, 2021, 2026];

const CAMERA_FOCUS = {
  label: "Servizio studi della Camera",
  url: "https://temi.camera.it/leg19/temi/la-vicenda-di-ilva-s-p-a.html",
};

export const OWNERS = [
  {
    from: 1955,
    label: "Prima della fabbrica: uliveti e masserie",
    source: { label: "M. Gamba, Geotema 72, 2023", url: "https://www.ageiweb.it/geotema/wp-content/uploads/2024/04/72_3_Gamba.pdf" },
  },
  { from: 1960, label: "Cantiere dell'IRI-Finsider, dal 9 luglio 1960", source: HISTORY },
  {
    from: 1965,
    label: "Italsider, pubblica, inaugurata il 10 aprile 1965",
    source: { label: "Archivio Luce", url: "https://patrimonio.archivioluce.com/luce-web/detail/IL5000056140/1/" },
  },
  {
    from: 1995,
    label: "Gruppo Riva, dal 1995",
    source: {
      label: "Corte dei conti, relazione sull'IRI 1993-1996, p. 56",
      url: "https://leg13.camera.it/_dati/leg13/lavori/documentiparlamentari/indiceetesti/xv/075t01_RS/00000004.pdf",
    },
  },
  {
    from: 2013,
    label: "Ilva commissariata, da giugno 2013",
    source: { label: "D.L. 61/2013", url: "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legge:2013-06-04;61" },
  },
  { from: 2015, label: "Ilva in amministrazione straordinaria, dal 21 gennaio 2015", source: CAMERA_FOCUS },
  {
    from: 2018,
    label: "Trasferita ad ArcelorMittal dal 1° novembre 2018",
    source: {
      label: "Corte dei conti, rendiconto 2018, p. 88",
      url: "https://documenti.camera.it/_dati/leg18/lavori/documentiparlamentari/indiceetesti/014/002v02_RS/00000006.pdf",
    },
  },
  { from: 2021, label: "Acciaierie d'Italia: ArcelorMittal e, dal 14 aprile 2021, Invitalia", source: CAMERA_FOCUS },
  { from: 2024, label: "Acciaierie d'Italia in amministrazione straordinaria, dal 20 febbraio 2024", source: CAMERA_FOCUS },
] as const;

export function ownerOf(year: number) {
  return OWNERS.findLast((o) => o.from <= year)!;
}