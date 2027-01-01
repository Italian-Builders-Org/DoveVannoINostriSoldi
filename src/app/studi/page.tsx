import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import Image from "next/image";
import { papers } from "@/lib/papers";
import { monthlyReports } from "@/lib/monthly-reports";
import { MONTHLY_REPORT_SERIES, issueMonthLabel } from "@/lib/monthly-reports-contract";
import stateBudgetReport from "@/lib/reports/state-budget-publication";
import { PUBLIC_SITE_URL } from "@/lib/site";
import { Icon, type IconName } from "@/components/icons";
import { StudyArt, hasStudyArt } from "./study-art";
import styles from "./studies.module.css";

type Paper = ReturnType<typeof papers.listPublished>[number];

const description = "Studi e analisi sui dati pubblici italiani: paper, quaderni e edizioni mensili in un unico archivio.";
const date = new Intl.DateTimeFormat("it-IT", { dateStyle: "long", timeZone: "UTC" });
const isoDay = (value: string) => date.format(new Date(`${value}T00:00:00Z`));

export const metadata = publicPageMetadata({
  path: "/studi",
  title: "Studi",
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}/studi` },
  openGraph: { type: "website", title: "Studi", description, url: `${PUBLIC_SITE_URL}/studi`, locale: "it_IT" },
});

/** One archive card. Every card has the same shape; papers add version, PDF and checksum. */
type Entry = {
  id: string;
  kind: string;
  topic: string;
  title: string;
  href: string;
  summary: string;
  cta: string;
  meta?: string;
  warning?: string;
  links?: { href: string; label: string; download?: boolean }[];
  paper?: Paper;
};

type Theme = { id: string; title: string; lead: string; icon: IconName; entries: Entry[] };

/** A text-free preview: the study map, a small chart or pictogram, or the theme icon. */
function EntryPreview({ entry, icon }: { entry: Entry; icon: IconName }) {
  const { id } = entry;
  return (
    <span className={styles.media} aria-hidden="true">
      {id === "comuni-dissesto" ? (
        // The only captured preview without text: the map of the study.
        <Image src="/home/studi/comuni-dissesto.webp" width={640} height={400} sizes="(max-width: 600px) 112px, 400px" alt="" />
      ) : hasStudyArt(id) ? (
        <StudyArt id={id} />
      ) : (
        <span className={styles.placeholder}>
          <Icon name={icon} size={32} strokeWidth={1.5} />
        </span>
      )}
    </span>
  );
}

function paperEntry(paper: Paper, topic: string): Entry {
  const pdfHref = paper.pdfUrl.startsWith(`${PUBLIC_SITE_URL}/`) ? paper.pdfUrl.slice(PUBLIC_SITE_URL.length) : paper.pdfUrl;
  return {
    id: paper.slug,
    kind: "Paper",
    topic,
    title: paper.title,
    href: paper.webPath ?? pdfHref,
    summary: paper.abstract,
    cta: "Leggi lo studio",
    meta: `Versione ${paper.version} · ${paper.authors.join(", ")} · ${isoDay(paper.publishedOn)}`,
    links: [
      { href: pdfHref, label: `PDF v${paper.version}`, download: true },
      { href: paper.reproducibilityUrl, label: "Dati e codice" },
    ],
    paper,
  };
}

function EntryCard({ entry, icon }: { entry: Entry; icon: IconName }) {
  return (
    <article className={styles.entry} id={entry.id}>
      <EntryPreview entry={entry} icon={icon} />
      <p className={styles.kicker}>
        <span className={styles.kind}>{entry.kind}</span>
        <span>{entry.topic}</span>
      </p>
      {/* The title link covers the whole card; the secondary links sit above it. */}
      <h3 className={styles.entryTitle}>
        <Link href={entry.href} className={styles.stretched}>
          {entry.title}
        </Link>
      </h3>
      {entry.meta && <p className={styles.entryMeta}>{entry.meta}</p>}
      {entry.warning && <p className={styles.warning}>{entry.warning}</p>}
      <p className={styles.summary}>{entry.summary}</p>
      <div className={styles.footer}>
        <span className={styles.cta} aria-hidden="true">
          {entry.cta} <span className={styles.arrow}>→</span>
        </span>
        {entry.links && (
          <span className={styles.links}>
            {entry.links.map((link) => (
              <a key={link.href} href={link.href} download={link.download || undefined}>
                {link.label}
              </a>
            ))}
          </span>
        )}
      </div>
      {entry.paper && (
        <details className={styles.verify}>
          <summary>Limiti dello studio e verifica del PDF</summary>
          <p>{entry.paper.limitations}</p>
          <p className={styles.hash}>
            SHA-256 del PDF: <code>{entry.paper.pdfSha256}</code>
          </p>
        </details>
      )}
    </article>
  );
}

export default function StudiesPage() {
  const published = papers.listPublished();
  const paperBySlug = new Map(published.map((paper) => [paper.slug, paper]));
  const placed = new Set<string>();
  const paper = (slug: string, topic: string): Entry[] => {
    const found = paperBySlug.get(slug);
    if (!found) return [];
    placed.add(slug);
    return [paperEntry(found, topic)];
  };
  const monthly = monthlyReports.listPublished();

  const themes: Theme[] = [
    {
      id: "comuni",
      icon: "map",
      title: "Comuni e territori",
      lead: "Come stanno i conti dei Comuni, quanto incassano, come li controlla la Corte dei conti e quanto spendono per le feste.",
      entries: [
        {
          id: "comuni-dissesto",
          kind: "Studio",
          topic: "Finanza dei Comuni",
          title: "Comuni in dissesto o riequilibrio: dove sono e cosa dicono i conti di cassa",
          href: "/comuni/dissesto",
          summary:
            "L'elenco della Corte dei conti dei 484 Comuni in dissesto o in riequilibrio al 31 dicembre 2025, con anticipazioni di tesoreria, rimborso dei prestiti, ritardi nei pagamenti e investimenti di tutti i Comuni dai dati SIOPE e PCC.",
          cta: "Leggi lo studio",
        },
        {
          id: "comuni-riscossione",
          kind: "Studio",
          topic: "Entrate dei Comuni",
          title: "IMU, TARI e multe: quanto riescono a incassare i Comuni",
          href: "/comuni/riscossione",
          summary:
            "Quanto i Comuni incassano entro l'anno di IMU, TARI e multe nei rendiconti 2023-2025: confronto tra Regioni, grandi città e Comuni con i conti in difficoltà, e ricerca per Comune.",
          cta: "Leggi lo studio",
        },
        {
          id: "comuni-consumo-suolo",
          kind: "Studio",
          topic: "Territorio",
          title: "Consumo di suolo: dove si costruisce mentre gli abitanti calano",
          href: "/comuni/consumo-suolo",
          summary:
            "Suolo consumato, popolazione e permessi di costruire messi a confronto Comune per Comune dal 2015 al 2023, con i dati ISPRA, ISTAT e dei rendiconti: Regioni, grandezza dei Comuni e ricerca.",
          cta: "Leggi lo studio",
        },
        {
          id: "corte-dei-conti-bilanci-locali",
          kind: "Studio",
          topic: "Controlli sui bilanci",
          title: "Corte dei conti e bilanci locali: le delibere 2020-2026 in numeri",
          href: "/studi/corte-dei-conti-bilanci-locali",
          summary:
            "Le delibere con cui la Corte dei conti esamina i bilanci di Comuni ed enti sanitari dal 2020 al 2026: quanti Comuni ha controllato ogni regione, piani di riequilibrio respinti, Comuni in dissesto, temi citati e sanità.",
          cta: "Leggi lo studio",
        },
        {
          id: "capodanno-piazza",
          kind: "Classifica",
          topic: "Spesa dei Comuni",
          title: "Capodanno in piazza 2025/26: quanto spendono i Comuni per abitante",
          href: "/spese/capodanno-piazza",
          summary:
            "Gli affidamenti ANAC dei Comuni per la notte di Capodanno: classifica per abitante, regioni con il numero di Comuni, il caso della Sardegna e di Olbia, i contratti più grandi con il loro CIG.",
          cta: "Apri la classifica",
        },
        {
          id: "luminarie-natale",
          kind: "Classifica",
          topic: "Spesa dei Comuni",
          title: "Luminarie di Natale 2025: quali Comuni spendono di più per abitante",
          href: "/spese/luminarie-natale",
          summary:
            "Gli affidamenti ANAC dei Comuni per luminarie e addobbi del Natale 2025, divisi per abitante: classifica sopra e sotto i 5.000 abitanti, ogni importo con il suo CIG.",
          cta: "Apri la classifica",
        },
      ],
    },
    {
      id: "conti",
      icon: "money",
      title: "Conti dello Stato, imprese e sprechi",
      lead: "Spesa dello Stato, aiuti alle imprese e costi evitabili.",
      entries: [
        {
          id: stateBudgetReport.slug,
          kind: "Analisi",
          topic: "Bilancio dello Stato",
          title: stateBudgetReport.title,
          href: `/studi/${stateBudgetReport.slug}`,
          summary: stateBudgetReport.summary,
          cta: "Leggi l'analisi",
          meta: `Aggiornata il ${isoDay(stateBudgetReport.updatedOn)}`,
          links: [{ href: stateBudgetReport.pdfPath, label: "PDF", download: true }],
        },
        ...paper("tre-interventi-sprechi", "Spesa pubblica"),
        {
          id: "manovra-2027-2029",
          kind: "Studio",
          topic: "Legge di bilancio",
          title: "La manovra 2027-2029, tema per tema",
          href: "/studi/manovra-2027-2029",
          summary:
            "Sanità, pensioni, scuola, difesa, investimenti, debito, Regioni e Comuni: quanto vale ogni tema dal 2027 al 2029 e che cosa prevedono le misure, con il comma.",
          cta: "Leggi lo studio",
        },
        {
          id: "ex-ilva",
          kind: "Studio",
          topic: "Imprese e partecipazioni pubbliche",
          title: "Quanti soldi pubblici sono andati all'ex Ilva di Taranto",
          href: "/studi/ex-ilva",
          summary:
            "Prestiti dello Stato, Invitalia, garanzie, cassa integrazione e bonifiche dal 2012 al 2026: ogni importo con la legge e il documento ufficiale, con i soldi versati separati da quelli solo stanziati.",
          cta: "Leggi lo studio",
        },
        {
          id: "tax-credit-film-natale",
          kind: "Studio",
          topic: "Cinema e audiovisivo",
          title: "Tax credit ai film di Natale: quanto ha riconosciuto lo Stato dal 2014 al 2024",
          href: "/studi/tax-credit-film-natale",
          summary:
            "Film, serie TV e opere per lo streaming con il Natale nel titolo: credito d'imposta riconosciuto anno per anno negli elenchi ufficiali del Ministero della Cultura, chi l'ha ricevuto e le nuove aliquote del 2026.",
          cta: "Leggi lo studio",
        },
        {
          id: "spesa-scuola-e-risultati",
          kind: "Studio",
          topic: "Scuola",
          title: "Spesa per la scuola e risultati INVALSI, regione per regione",
          href: "/studi/spesa-scuola-e-risultati",
          summary:
            "Quanto spendono Stato, Comuni e Province per ogni alunno, accanto ai risultati delle prove INVALSI e OCSE PISA. Il confronto fra 18 regioni, le ragioni delle differenze e la tabella completa.",
          cta: "Leggi lo studio",
        },
        {
          id: "deficit-e-prestiti",
          kind: "Studio",
          topic: "Deficit e credito",
          title: "Deficit pubblico e prestiti delle banche, anno per anno",
          href: "/studi/deficit-e-prestiti",
          summary:
            "Il deficit dell'Italia e i prestiti delle banche a famiglie e imprese, tolti i rimborsi, dal 2004 al 2025. Chi ha ricevuto credito, quanto pesano gli interessi sul debito e la tabella completa.",
          cta: "Leggi lo studio",
        },
        {
          id: "superbonus",
          kind: "Studio",
          topic: "Casa e bonus edilizi",
          title: "Superbonus: quanto costa allo Stato, regione per regione",
          href: "/studi/superbonus",
          summary:
            "Le detrazioni maturate con il Superbonus per regione e per abitante, condomini e case unifamiliari a confronto, andamento mese per mese e peso delle frodi, dai report ENEA e dai dati dell'Agenzia delle Entrate.",
          cta: "Leggi lo studio",
        },
        {
          id: "appalti-senza-gara",
          kind: "Studio",
          topic: "Appalti",
          title: "Appalti senza gara: dove sono e chi li affida",
          href: "/appalti/senza-gara",
          summary:
            "Affidamenti diretti e procedure negoziate senza bando da 40.000 euro in su, dal 2019 al 2025: confronto tra Regioni, province e tipi di ente, ricerca per ente e controllo dei 18.282 affidamenti sopra soglia senza un'eccezione indicata.",
          cta: "Leggi lo studio",
        },
        {
          id: "spesa-informatica",
          kind: "Studio",
          topic: "Informatica pubblica",
          title: "Quanto spende la PA in informatica e quanto subappalta",
          href: "/studi/spesa-informatica",
          summary:
            "Pagamenti 2019-2026 di Regioni, sanità, Comuni e università per software, licenze e computer. Come comprano, quali imprese vincono di più, gli importi impossibili nei dati ANAC e la quota di contratti con un subappalto.",
          cta: "Leggi lo studio",
        },
        {
          id: "sisma-2016-centro-italia",
          kind: "Studio",
          topic: "Ricostruzione",
          title: "Sisma 2016 Centro Italia: fondi e stato dei lavori",
          href: "/studi/sisma-2016-centro-italia",
          summary:
            "Quanto è stato concesso e pagato per le case, a che punto sono le 3.667 opere pubbliche, quali contratti hanno varianti o sospensioni e che cosa manca nei dati.",
          cta: "Leggi lo studio",
        },
        {
          id: "societa-partecipate",
          kind: "Studio",
          topic: "Società pubbliche",
          title: "Società pubbliche: consulenze, perdite e cause",
          href: "/studi/societa-partecipate",
          summary:
            "Chi compra consulenze tra le società a controllo pubblico, da chi e come; quali società perdono da anni; crediti incerti, cause e delibere della Corte dei conti. Con una scheda per ognuna delle 4.963 società.",
          cta: "Leggi lo studio",
        },
      ],
    },
    {
      id: "fisco",
      icon: "receipt",
      title: "Fisco e tasse",
      lead: "Quanto rendono e chi pagherebbe imposte nuove o esistenti.",
      entries: [
        {
          id: "exit-tax",
          kind: "Studio",
          topic: "Fisco e residenza",
          title: "Exit tax: quanto vale tassare chi porta la residenza all'estero",
          href: "/studi/exit-tax",
          summary:
            "L'imposta proposta dal Governo a ottobre e quella, più ristretta, della legge di bilancio 2027: la stima del Governo rifatta passo per passo, scenari dichiarati come ipotesi e il confronto con Francia, Germania, Spagna, Stati Uniti e Norvegia.",
          cta: "Leggi lo studio",
        },
        {
          id: "patrimoniale",
          kind: "Studio",
          topic: "Fisco e ricchezza",
          title: "Patrimoniale: quanto potrebbe rendere e chi la pagherebbe",
          href: "/studi/patrimoniale",
          summary:
            "Come è distribuita la ricchezza delle famiglie, le imposte sul patrimonio che esistono già, le proposte in Parlamento, scenari di gettito dichiarati come ipotesi e il confronto con Svizzera, Norvegia, Spagna e Francia.",
          cta: "Leggi lo studio",
        },
        {
          id: "otto-e-due-per-mille",
          kind: "Studio",
          topic: "Fisco e destinazioni IRPEF",
          title: "8 e 2 per mille: dove vanno le scelte sulla dichiarazione dei redditi",
          href: "/studi/otto-e-due-per-mille",
          summary:
            "Quanto ricevono lo Stato, la Chiesa cattolica e le altre confessioni dall'8 per mille dal 2008, e quanto ricevono i partiti dal 2 per mille, con le serie ufficiali del Dipartimento delle Finanze.",
          cta: "Leggi lo studio",
        },
      ],
    },
    {
      id: "welfare",
      icon: "society",
      title: "Welfare e scuola",
      lead: "Dove vanno i soldi per famiglie, bambini e studenti.",
      entries: [
        {
          id: "famiglie",
          kind: "Pagina",
          topic: "Spese e protezione sociale",
          title: "Famiglie e figli: quanto spende l'Italia",
          href: "/spese/famiglie",
          summary:
            "Assegno unico INPS 2022-2024 e spesa per famiglie e figli contro vecchiaia e superstiti nei 27 Paesi UE dal 2012, dai conti Eurostat: in percentuale del PIL, per persona e al netto delle tasse.",
          cta: "Apri la pagina",
        },
        ...paper("dai-fondi-ai-posti", "Asili nido e PNRR"),
        {
          id: "studentati-pnrr",
          kind: "Studio",
          topic: "PNRR e università",
          title: "Studentati PNRR: 63 mila posti, ma dove e per chi?",
          href: "/pnrr/studentati",
          summary:
            "I 952 interventi per alloggi universitari controllati uno per uno: posti già aperti, distanza dai capoluoghi, fabbisogno del 20% dei fuori sede, quota del Mezzogiorno, gestori privati e pagamenti, con il confronto con la L. 338/2000 e la nota Svimez.",
          cta: "Leggi lo studio",
        },
      ],
    },
    {
      id: "leggi",
      icon: "institutions",
      title: "Leggi e istituzioni",
      lead: "Quanto costano e come funzionano leggi, Parlamento e giustizia.",
      entries: [
        {
          id: "leggi-di-bilancio",
          kind: "Studio",
          topic: "Legge di bilancio",
          title: "Dieci leggi di bilancio: quanto ognuna riscrive le precedenti",
          href: "/studi/leggi-di-bilancio",
          summary:
            "Le leggi di bilancio dal 2017 al 2026 lette comma per comma: chi richiama chi, quali commi modificano, prorogano o rifinanziano le vecchie manovre e quali misure tornano ogni anno.",
          cta: "Leggi lo studio",
        },
        {
          id: "leggi-alla-prova",
          kind: "Studio",
          topic: "Leggi e conti pubblici",
          title: "Le leggi alla prova dei numeri",
          href: "/studi/leggi-alla-prova",
          summary:
            "Superbonus, reddito di cittadinanza, assegno di inclusione, decontribuzioni, cuneo fiscale, flat tax e assegno unico: costo previsto, costo osservato, beneficiari e valutazioni, ogni cifra con la frase del documento ufficiale.",
          cta: "Leggi lo studio",
        },
        {
          id: "dvns-law",
          kind: "Studio",
          topic: "Esperimento",
          title: "DVNS Law: errori e storia delle leggi italiane",
          href: "/dvns-law",
          summary:
            "Due studi sulle leggi italiane: gli errori nei testi, con la frase esatta e il link alla fonte, e la storia di 205.125 atti dello Stato, versione per versione.",
          cta: "Leggi lo studio",
        },
        {
          id: "redditi-parlamentari",
          kind: "Studio",
          topic: "Parlamento e trasparenza",
          title: "Redditi dei parlamentari: cosa dicono le dichiarazioni",
          href: "/studi/redditi-parlamentari",
          summary:
            "Top 10, Governo Meloni e confronti tra gruppi dai documenti ufficiali, con rimando alla banca dati completa dei 676 profili.",
          cta: "Leggi lo studio",
        },
        ...paper("presenze-camera", "Parlamento"),
        {
          id: "costo-magistratura",
          kind: "Studio",
          topic: "Giustizia e personale pubblico",
          title: "Quanto costa la magistratura: magistrati, stipendi e spesa dello Stato",
          href: "/studi/costo-magistratura",
          summary:
            "Quanti sono i magistrati, quanto guadagnano in media e quanto costano allo Stato, con le cifre circolate online verificate una per una sulle fonti ufficiali.",
          cta: "Leggi lo studio",
        },
      ],
    },
  ];
  // Un paper nuovo non ancora assegnato a un tema resta visibile in un gruppo a parte.
  const otherPapers = published.filter((item) => !placed.has(item.slug));
  if (otherPapers.length > 0) {
    themes.push({
      id: "altri-paper",
      icon: "file",
      title: "Altri paper",
      lead: "Paper pubblicati non ancora assegnati a un tema.",
      entries: otherPapers.map((item) => paperEntry(item, "Paper")),
    });
  }
  themes.push(
    {
      id: "mensili",
      icon: "calendar",
      title: MONTHLY_REPORT_SERIES.title,
      lead: "Un'edizione al mese sui dati pubblici del periodo.",
      entries: monthly.map((report) => ({
        id: report.issueMonth,
        kind: "Edizione mensile",
        topic: issueMonthLabel(report.issueMonth),
        title: report.title,
        href: report.href,
        summary: report.teaser,
        cta: "Leggi l'edizione",
      })),
    },
    {
      id: "cataloghi",
      icon: "research",
      title: "Cataloghi di ricerca",
      lead: "Temi da approfondire, non risultati accertati.",
      entries: [
        {
          id: "rendite-inefficienze",
          kind: "Catalogo",
          topic: "Da verificare",
          title: "Rendite e inefficienze: casi da verificare",
          href: "/studi/rendite-inefficienze",
          warning: "Non è uno studio concluso di DVNS.",
          summary:
            "79 domande di indagine e sette proposte di riforma, con fonti ufficiali di partenza. Nessuna stima economica non documentata.",
          cta: "Esplora il catalogo",
        },
      ],
    },
  );

  return (
    <main className={`shell page ${styles.page}`}>
      <header className="page-intro">
        <span className={styles.eyebrow}>Ricerca civica · Pubblicazioni</span>
        <h1>Studi</h1>
        <p>
          Paper, analisi ed edizioni mensili raggruppati per tema, con fonti e materiali riproducibili.
          Ogni uscita conserva il proprio periodo di osservazione, le versioni e i limiti dichiarati.
        </p>
      </header>

      <nav aria-label="Temi degli studi">
        <ul className={`count-index ${styles.themes}`}>
          {themes.map((theme) => (
            <li key={theme.id}>
              <a href={`#${theme.id}`}>
                {theme.title}
                <span aria-label={`${theme.entries.length} voci`}>
                  {theme.entries.length}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {themes.map((theme) => (
        <section className={styles.group} id={theme.id} aria-labelledby={`${theme.id}-title`} key={theme.id}>
          <div className={styles.groupHeader}>
            <h2 id={`${theme.id}-title`}>{theme.title}</h2>
            <p className={styles.lead}>{theme.lead}</p>
          </div>
          {theme.entries.length === 0 ? (
            <p className={styles.lead}>Non ci sono ancora edizioni pubblicate.</p>
          ) : (
            <div className={styles.grid} data-columns={theme.entries.length % 3 === 1 && theme.entries.length > 1 ? 2 : 3}>
              {theme.entries.map((entry) => (
                <EntryCard entry={entry} icon={theme.icon} key={entry.id} />
              ))}
            </div>
          )}
        </section>
      ))}

      <aside className={styles.note}>
        Pubblichiamo studi con una domanda di ricerca, un metodo esplicito, fonti verificabili e materiali riproducibili. La
        pubblicazione sul sito non equivale a peer review esterna: lo stato della revisione è dichiarato per ciascun lavoro,
        insieme ai limiti e alle correzioni. <Link href="/metodologia">Come leggiamo i dati</Link>
      </aside>
    </main>
  );
}
