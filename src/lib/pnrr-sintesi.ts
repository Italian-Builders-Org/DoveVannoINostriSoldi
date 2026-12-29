import sintesi from "@/data/generated/pnrr-sintesi.json";
import { readableTitle } from "@/lib/readable-case";
import paymentsMetadata from "@/data/generated/pnrr-projects-index/payments-meta.json";

/** Registrations, PNRR funding and PNRR payments of one part of the plan. */
export type Gruppo = Readonly<{ code: string; name: string; registrations: number; fundingCents: number; paidCents: number; withPaymentRow: number; concluded: number }>;
export type Regione = Gruppo & Readonly<{ residents: number | null; missionsCents: Readonly<Record<string, number>> }>;
export type Progetto = Readonly<{ cup: string; title: string; implementer: string; measure: string; region: string; state: string; fundingCents: number; paidCents: number | null }>;

if (sintesi.paymentsSha256 !== paymentsMetadata.file.sha256 || sintesi.projectsReceiptSha256 !== paymentsMetadata.projectsReceiptSha256
  || sintesi.totals.paidCents !== paymentsMetadata.totals.matchedPaymentPnrrCents) {
  throw new Error("Sintesi PNRR di un'altra versione dei dati: rieseguire scripts/etl/pnrr_sintesi.py.");
}

export const pnrrSintesi = sintesi;
export const missioni: readonly Gruppo[] = sintesi.missions;
export const misure: readonly Gruppo[] = sintesi.measures;
export const amministrazioni: readonly Gruppo[] = sintesi.administrations;
export const attuatori: readonly Gruppo[] = sintesi.implementers;
export const maggiori: readonly Progetto[] = sintesi.largest;
const luoghi: readonly Regione[] = sintesi.regions;
/** The twenty Regions, and apart what cannot be given to one of them. */
export const regioni = luoghi.filter((r): r is Regione & { residents: number } => r.residents !== null);
export const nazionali = luoghi.find((r) => r.code === "000")!;
export const piuRegioni = luoghi.find((r) => r.code === "piu-regioni")!;

const DOPO = "2027";
/** Planned end: years up to 2023 and from 2027 on hold few projects, so each side is one column. */
export function fineprevista() {
  const somma = (nome: string, righe: readonly Gruppo[]) => ({ nome, progetti: righe.reduce((n, r) => n + r.registrations, 0), cents: righe.reduce((n, r) => n + r.fundingCents, 0) });
  const anni = sintesi.endYears.filter((r) => /^\d{4}$/u.test(r.code));
  return [
    somma("fino al 2023", anni.filter((r) => r.code <= "2023")),
    ...["2024", "2025", "2026"].map((anno) => somma(anno, anni.filter((r) => r.code === anno))),
    somma("dal 2027", anni.filter((r) => r.code >= DOPO)),
    somma("senza data", sintesi.endYears.filter((r) => !/^\d{4}$/u.test(r.code))),
  ];
}

/** The source cuts names at 40 characters: the ones on the page are completed by hand. */
const ENTI: Readonly<Record<string, string>> = {
  "RETE FERROVIARIA ITALIANA - SOCIETA' PER": "Rete Ferroviaria Italiana",
  "MIMIT - MINISTERO DELLE IMPRESE E DEL MA": "Ministero delle Imprese",
  "INFRASTRUTTURE E TELECOMUNICAZIONI PER L": "Infratel Italia",
  "E-DISTRIBUZIONE S.P.A.": "E-distribuzione",
  "MINISTERO DELLA GIUSTIZIA - AMMINISTRAZI": "Ministero della Giustizia",
  "GESTORE DEI SERVIZI ENERGETICI-GSE SPA": "GSE, servizi energetici",
  "ISTITUTO DI SERVIZI PER IL MERCATO AGRIC": "ISMEA, mercato agricolo",
  "TERNA-RETE ELETTRICA NAZIONALE SOCIETA'": "Terna",
  "AGENZIA NAZIONALE PER L'ATTRAZIONE DEGLI": "Invitalia",
  "AGENCE SPATIALE EUROPEENNE": "Agenzia spaziale europea",
  "CASSA DEPOSITI E PRESTITI SOCIETA' PER": "Cassa Depositi e Prestiti",
  "MIN AMBIENTE E SICUREZZA ENERGETICA": "Ministero dell’Ambiente",
  "MINISTERO INFRASTRUTTURE E TRASPORTI": "Ministero delle Infrastrutture",
  "MINISTERO IMPRESE E DEL MADE IN ITALY": "Ministero delle Imprese",
  "MINISTERO DELL'ISTRUZIONE E MERITO": "Ministero dell’Istruzione",
  "MIN DELL'UNIVERSITA' E DELLA RICERCA": "Ministero dell’Università",
  "MIN AGRIC. SOVRANITA' ALIM. E FORESTE": "Ministero dell’Agricoltura",
  "MINISTERO DEL LAVORO E POLITICHE SOCIALI": "Ministero del Lavoro",
  "MINISTERO DELL'ECONOMIA E DELLE FINANZE": "Ministero dell’Economia",
  "MINISTERO DELL'INTERNO": "Ministero dell’Interno",
  "MIN AFFARI ESTERI E COOPERAZ INT": "Ministero degli Esteri",
  "GIUST AMM.VA (CONSIGLIO DI STATO E TAR)": "Consiglio di Stato e TAR",
  "PCM - DIPARTIM. TRASFORMAZIONE DIGITALE": "Trasformazione digitale (Presidenza)",
  "PCM - DIP POLITICHE DI COESIONE": "Politiche di coesione (Presidenza)",
  "PCM - DIP PROTEZIONE CIVILE": "Protezione civile (Presidenza)",
  "PCM - DIPARTIMENTO FUNZIONE PUBBLICA": "Funzione pubblica (Presidenza)",
  "PCM - DIPARTIMENTO PER LO SPORT": "Sport (Presidenza)",
  "PCM - DIP POL GIOVAN E SERV CIV UNIVERS": "Giovani e servizio civile (Presidenza)",
  "PCM - DIP PARI OPPORTUNITA E FAMIGLIA": "Pari opportunità e famiglia (Presidenza)",
  "PCM - DIP AFFARI REGIONALI E AUTONOMIE": "Affari regionali (Presidenza)",
  "PCM - STRUTTURA COMMISS. RICOSTRUZIONE": "Ricostruzione (Presidenza)",
  "PCM - STRUTTURA DI MISSIONE PNRR": "Struttura PNRR (Presidenza)",
};
export const enteNoto = (nome: string): string | undefined => ENTI[nome.trim()];

/** Titles of the projects in the chart, with the capitals and the words the source leaves out. */
const PROGETTI: Readonly<Record<string, string>> = {
  F81H92000000008: "Terzo Valico dei Giovi, ferrovia",
  B54D24003840006: "Filiere industriali più resistenti",
  J41E91000000009: "Ferrovia Verona-Bivio Vicenza",
  J89J21009760006: "Assunzioni nell’Ufficio per il processo",
  F81H91000000008: "Ferrovia Brescia-Verona",
  J41H01000080008: "Ferrovia Cancello-Frasso-Vitulano",
  J58G21000010007: "Satelliti per osservare la Terra",
  J71J20000110008: "Ferrovia Battipaglia-Romagnano",
  B54D24003850006: "Tecnologie a zero emissioni",
  J77I04000000009: "Ferrovia Apice-Hirpinia",
  F44H25001010006: "Fondo per gli alloggi degli studenti",
  J11H02000070008: "Ferrovia Giampilieri-Fiumefreddo",
};
export const titoloProgetto = (p: Pick<Progetto, "cup" | "title">): string => PROGETTI[p.cup] ?? readableTitle(p.title.toUpperCase());
/** What has been paid, or null when no registration of the group is in the payments file. */
export const pagato = (g: Pick<Gruppo, "paidCents" | "withPaymentRow">): number | null => (g.withPaymentRow ? g.paidCents : null);

/** Shorter names for the measures shown in the chart; the exact ones stay in the table. */
const MISURE: Readonly<Record<string, string>> = {
  "M1C1I1.02": "Cloud per Comuni e altri enti locali",
  "M1C1I3.00": "Assunzioni nei tribunali",
  "M1C2I1.01": "Transizione 4.0, credito d’imposta",
  "M1C2I3.01": "Banda ultralarga e 5G",
  "M1C2I5.01": "Sostegno alle filiere industriali",
  "M2C1I2.02": "Pannelli solari per l’agricoltura",
  "M2C2I2.01": "Rete elettrica intelligente",
  "M2C2I4.02": "Metropolitane, tram e autobus",
  "M2C2I4.04": "Autobus e treni verdi",
  "M2C2I5.01": "Industria verde",
  "M2C2I5.1B": "Industria verde, contratti di sviluppo",
  "M2C3I2.01": "Ecobonus",
  "M2C4I2.01": "Alluvioni e frane",
  "M3C1I1.01": "Alta velocità verso il Sud",
  "M3C1I1.02": "Alta velocità nel Nord",
  "M3C1I1.04": "Sicurezza dei treni (ERTMS)",
  "M3C1I1.10": "Ferrovie delle città e delle Regioni",
  "M4C1I1.01": "Asili nido e scuole dell’infanzia",
  "M4C1I3.02": "Scuola 4.0, aule e laboratori",
  "M4C1I3.03": "Sicurezza delle scuole",
  "M4C2I1.03": "Partenariati fra università e imprese",
  "M5C1R1.01": "Politiche per il lavoro",
  "M5C2I2.01": "Rigenerazione urbana",
  "M5C2I2.02": "Piani urbani integrati",
  "M5C2I2.03": "Qualità dell’abitare",
  "M6C1I1.01": "Case della Comunità",
  "M6C1I1.02": "Cure a casa e telemedicina",
  "M6C2I1.01": "Macchinari e digitale negli ospedali",
  "M7C1I15.1": "Transizione 5.0",
};
export const nomeMisura = (r: Pick<Gruppo, "code" | "name">): string => MISURE[r.code] ?? r.name.replace(/^Misura rafforzata: /u, "");
