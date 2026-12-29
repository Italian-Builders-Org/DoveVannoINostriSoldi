import Link from "next/link";

import { Colonne } from "@/components/dossier/colonne";
import dossier from "@/components/dossier/dossier.module.css";
import { importo, pct, uno } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { Annuale } from "@/components/istituzioni/grafici";
import type { ParliamentStatement } from "@/lib/data/parliament-contract";
import { publicPageMetadata } from "@/lib/page-metadata";
import { parliamentSnapshot } from "@/lib/parliament-snapshot";

import styles from "./parlamento.module.css";
import { type AnnoDiSpesa, VociDiSpesa } from "./voci-di-spesa";

// Static page: the data are read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

export const metadata = publicPageMetadata({
  path: "/parlamento",
  title: "Spese Camera, Senato e Quirinale",
  description:
    "Quanto spendono Camera, Senato e Presidenza della Repubblica, anno per anno e voce per voce: deputati e senatori, personale, pensioni, beni e servizi.",
});

/** The snapshot is in millions of euro. */
const cents = (million: number) => Math.round(million * 1e8);

function istituzione(id: "camera" | "senato" | "quirinale") {
  const chamber = parliamentSnapshot.chambers.find((c) => c.id === id);
  if (!chamber) throw new Error(`Bilancio assente: ${id}`);
  return chamber;
}

function valore(statement: ParliamentStatement, key: string): number {
  const value = statement.values?.[key];
  if (value === undefined) throw new Error(`${statement.title}: manca ${key}`);
  return cents(value);
}

/** Years with a breakdown by item, oldest first. */
const conVoci = (statements: readonly ParliamentStatement[]) => statements.filter((s) => s.categories?.length).toSorted((a, b) => a.year - b.year);

function perVoce(statements: readonly ParliamentStatement[], totale: string): AnnoDiSpesa[] {
  return statements.map((s) => ({
    anno: s.year,
    totale: valore(s, totale),
    voci: s.categories!.map((c) => ({
      id: c.id,
      nome: NOMI_VOCI[c.id] ?? c.label,
      cents: cents(c.paid),
      // Chapter numbers belong to the documents, not to the reading.
      dettaglio: (c.components ?? []).map((d) => ({ nome: d.label.replace(/ \(Cap\. [^)]*\)/u, ""), cents: cents(d.paid) })),
    })),
  }));
}

const NOMI_VOCI: Readonly<Record<string, string>> = {
  "functioning-other": "Funzionamento, beni e servizi",
  previdenza: "Spese previdenziali",
  investments: "Investimenti",
};

const colonne = (anni: readonly AnnoDiSpesa[]) => anni.map((a) => ({ id: String(a.anno), valore: a.totale, testo: uno(a.totale / 1e8) }));
const NOMI = { camera: "Camera", senato: "Senato", quirinale: "Quirinale" } as const;

export default function ParliamentPage() {
  const [camera, senato, quirinale] = [istituzione("camera"), istituzione("senato"), istituzione("quirinale")];
  const conti = { camera: conVoci(camera.statements), senato: conVoci(senato.statements), quirinale: conVoci(quirinale.statements) };
  const spese = { camera: perVoce(conti.camera, "effectivePayments"), senato: perVoce(conti.senato, "effectivePayments"), quirinale: perVoce(conti.quirinale, "plannedExpenditure") };
  const ultimo = { camera: spese.camera.at(-1)!, senato: spese.senato.at(-1)!, quirinale: spese.quirinale.at(-1)! };
  const massimo = Math.max(...Object.values(spese).flatMap((anni) => anni.map((a) => a.totale)));
  const pensioni = ultimo.camera.voci.find((v) => v.id === "pensions")!;
  const previsione = camera.statements.find((s) => s.kind === "budget")!;
  const dotazioni = (["camera", "senato", "quirinale"] as const).map((id) => ({ id, anno: conti[id].at(-1)!.year, cents: valore(conti[id].at(-1)!, "annualStateContribution") }));
  const dotazioneMassima = Math.max(...dotazioni.map((d) => d.cents));
  const serie = quirinale.statements.find((s) => s.highlights?.some((h) => h.id.startsWith("endowment-")))!.highlights!;
  const annoDotazione = ultimo.quirinale.anno;
  const avanzi = conti.camera.map((s) => valore(s, "finalAdministrationSurplus"));
  const documenti = parliamentSnapshot.chambers.flatMap((c) => c.statements.map((s) => ({ s, ente: c.name })));

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Quanto costano Camera, Senato e Quirinale</h1>
        <p>
          Le spese delle tre istituzioni anno per anno, le voci che pesano di più e i soldi che ricevono dallo Stato.
          C&apos;è anche una pagina su <Link href="/parlamento/indennita" prefetch={false}>indennità dei deputati e salari degli italiani</Link>.
        </p>
      </header>
      <dl className="stat-strip">
        <div><dt>Camera {ultimo.camera.anno}</dt><dd>{importo(ultimo.camera.totale)}</dd><span className="stat-note">spesa pagata</span></div>
        <div><dt>Senato {ultimo.senato.anno}</dt><dd>{importo(ultimo.senato.totale)}</dd><span className="stat-note">spesa pagata</span></div>
        <div><dt>Quirinale {ultimo.quirinale.anno}</dt><dd>{importo(ultimo.quirinale.totale)}</dd><span className="stat-note">spesa prevista</span></div>
        <div><dt>Pensioni della Camera</dt><dd>{pct(pensioni.cents, ultimo.camera.totale)}</dd><span className="stat-note">della spesa {ultimo.camera.anno}, personale ed ex deputati</span></div>
      </dl>
      <Indice voci={[["anni", "Anno per anno"], ["camera", "Camera"], ["senato", "Senato"], ["quirinale", "Quirinale"], ["stato", "Soldi dallo Stato"], ["metodo", "Fonti"]]} />

      <Sezione id="anni" titolo="La spesa anno per anno">
        <div className={styles.istituzioni}>
          <Annuale nome="Camera, spesa pagata" massimo={massimo} colonne={colonne(spese.camera)} didascalia={<>Camera<small>spesa pagata</small></>} />
          <Annuale nome="Senato, spesa pagata" massimo={massimo} colonne={colonne(spese.senato)} didascalia={<>Senato<small>spesa pagata</small></>} />
          <Annuale nome="Quirinale, spesa prevista" massimo={massimo} colonne={colonne(spese.quirinale)} didascalia={<>Quirinale<small>spesa prevista</small></>} />
        </div>
        <p className={dossier.nota}>
          Milioni di euro, stessa scala per i tre grafici. Camera e Senato pubblicano quanto hanno pagato, il Quirinale quanto prevede di spendere: per questo i tre importi non vanno sommati.
        </p>
        <p>Per il {previsione.year} la Camera prevede una spesa di {importo(valore(previsione, "plannedExpenditure"))}.</p>
      </Sezione>

      <Sezione id="camera" titolo="Le spese della Camera">
        <p>
          La voce più grande sono le pensioni, {importo(pensioni.cents)} nel {ultimo.camera.anno}. Il totale non equivale ai soli vitalizi:{" "}
          {pensioni.dettaglio.map((d) => `${importo(d.cents)} ${DESTINATARI[d.nome] ?? d.nome}`).join(" e ")}.
        </p>
        <VociDiSpesa id="camera" nome="Camera" anni={spese.camera} />
      </Sezione>

      <Sezione id="senato" titolo="Le spese del Senato">
        <VociDiSpesa id="senato" nome="Senato" anni={spese.senato} />
        <p className={dossier.nota}>Anche al Senato le spese previdenziali comprendono più dei vitalizi.</p>
      </Sezione>

      <Sezione id="quirinale" titolo="Le spese del Quirinale">
        <p>Sono le previsioni scritte all&apos;inizio di ogni anno.</p>
        <VociDiSpesa id="quirinale" nome="Quirinale" anni={spese.quirinale} />
      </Sezione>

      <Sezione id="stato" titolo="Quanto ricevono dallo Stato">
        <p>Ogni istituzione riceve ogni anno una somma dal bilancio dello Stato, chiamata dotazione.</p>
        <ul className={dossier.barre} data-dotazioni>
          {dotazioni.map((d) => <li key={d.id}><span>{NOMI[d.id]}, {d.anno}</span><strong>{importo(d.cents)}</strong><i><b style={{ width: `${(100 * d.cents) / dotazioneMassima}%` }} /></i></li>)}
        </ul>
        <div className={`${dossier.due} ${styles.serie}`}>
          <figure>
            <figcaption>Dotazione del Quirinale nel {annoDotazione}</figcaption>
            <p className={dossier.cifra}>{importo(cents(serie.find((h) => h.label === String(annoDotazione))!.value))}</p>
            <Colonne anni={serie.map((h) => Number(h.label))} valori={serie.map((h) => cents(h.value))} nome="Dotazione del Quirinale" scelto={annoDotazione} />
            <p className={dossier.nota}>Dal {serie[0].label} al {serie.at(-1)!.label}. Dopo il {annoDotazione} sono previsioni: {importo(cents(serie.at(-1)!.value))} l&apos;anno.</p>
          </figure>
          <figure>
            <figcaption>Avanzo della Camera a fine {ultimo.camera.anno}</figcaption>
            <p className={dossier.cifra}>{importo(avanzi.at(-1)!)}</p>
            <Colonne anni={spese.camera.map((a) => a.anno)} valori={avanzi} nome="Avanzo di amministrazione della Camera" />
            <p className={dossier.nota}>È la somma rimasta nei conti alla fine dell&apos;anno. Nel {spese.camera[0].anno} era di {importo(avanzi[0])}.</p>
          </figure>
        </div>
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i numeri">
        <p>
          Camera, Senato e Presidenza della Repubblica approvano ciascuna il proprio bilancio, con voci diverse.
          I pagamenti sono quelli riferiti all&apos;anno, senza le somme che entrano ed escono per conto di altri.
          Nel {spese.senato[0].anno} il Senato divideva le spese in modo un po&apos; diverso, quindi il confronto fra le sue voci è più solido dal {spese.senato[1].anno}.
          Gli importi non sono corretti per l&apos;aumento dei prezzi.
        </p>
        <p>Per il governo ci sono le pagine <Link href="/palazzo-chigi" prefetch={false}>Palazzo Chigi</Link> e <Link href="/ministeri" prefetch={false}>Ministeri</Link>.</p>
        <Fonti
          aggiornato={parliamentSnapshot.observedAt}
          fonti={documenti.map(({ s, ente }) => ({ id: `${ente}-${s.title}`, nome: s.title, ente, url: s.documentUrl, periodo: s.kind === "account" ? `spese pagate nel ${s.year}` : s.highlights?.some((h) => h.id.startsWith("endowment-")) ? `${serie[0].label}-${serie.at(-1)!.label}` : `previsioni ${s.year}` }))}
        />
      </Sezione>
    </main>
  );
}

const DESTINATARI: Readonly<Record<string, string>> = {
  "Deputati cessati dal mandato": "vanno agli ex deputati",
  "Personale in quiescenza": "a chi ha lavorato alla Camera",
};
