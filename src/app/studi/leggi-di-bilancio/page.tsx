import Link from "next/link";

import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { azioniPerAnno, commaId, datiMatrice, normattiva, RICORRENTE_DA, righeLeggi, STORIE, TITOLI, type Azione, type CommaRicorrente, type Storia } from "@/lib/leggi-di-bilancio";
import { loadLeggiDiBilancio } from "@/lib/leggi-di-bilancio-store";
import { publicPageMetadata } from "@/lib/page-metadata";
import { PUBLIC_SITE_URL } from "@/lib/site";

import base from "../manovra-2027-2029/studio.module.css";
import { Matrice } from "./matrice";
import styles from "./leggi-di-bilancio.module.css";

// Static page: the snapshot is read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

const PATH = "/studi/leggi-di-bilancio";
const title = "Leggi di bilancio dal 2017 al 2026: quanto ognuna riscrive le precedenti";
const description =
  "Dieci leggi di bilancio lette comma per comma su Normattiva: quali commi richiamano, modificano, prorogano o rifinanziano le manovre precedenti e quali misure tornano ogni anno.";

export const metadata = publicPageMetadata({
  path: PATH,
  image: "/og/leggi-di-bilancio.jpg",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

const N0 = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const N1 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const int = (n: number) => N0.format(n);
const pct = (part: number, total: number) => `${N1.format((100 * part) / total)}%`;
const sum = (values: readonly number[]) => values.reduce((a, n) => a + n, 0);
const date = (iso: string) => iso.split("-").reverse().join("/");
const livello = (n: number) => (n === 0 ? 0 : n < 10 ? 1 : n < 30 ? 2 : n < 50 ? 3 : 4);

const NOMI: Record<Azione, readonly [string, string]> = {
  modifica: ["Modificano il testo", "«sono apportate le seguenti modificazioni», «è sostituito», «è inserito»"],
  aumenta: ["Aggiungono soldi", "«è incrementato», «è rifinanziato», con un importo in euro"],
  riduce: ["Tolgono soldi", "«mediante corrispondente riduzione», «è ridotto», con un importo in euro"],
  abroga: ["Abrogano", "«è abrogato»"],
  proroga: ["Prorogano", "«è prorogato», «è differito»"],
  deroga: ["Fanno un'eccezione", "«in deroga a» quella legge"],
};
const ORDINE: readonly Azione[] = ["modifica", "aumenta", "riduce", "abroga", "proroga", "deroga"];

function Colonne({ anni, valori, max, nome }: Readonly<{ anni: readonly number[]; valori: readonly number[]; max: number; nome: string }>) {
  const top = Math.max(...valori);
  return (
    <div className={styles.colonne} role="img" aria-label={`${nome}: ${anni.map((y, i) => `${y} ${valori[i]}`).join(", ")}`}>
      {anni.map((anno, i) => (
        <div key={anno} aria-hidden="true" title={`${anno}: ${valori[i]}`}>
          <span><small data-top={valori[i] === top || undefined}>{valori[i]}</small><b style={{ height: `${(100 * valori[i]) / max}%` }} /></span>
          <em>{String(anno).slice(2)}</em>
        </div>
      ))}
    </div>
  );
}

function Ricorrente({ row, anni, legge }: Readonly<{ row: CommaRicorrente; anni: readonly number[]; legge: { legge: string; data: string } }>) {
  const [nome, spiegazione] = TITOLI[commaId(row.anno, row.art, row.comma)];
  return (
    <li>
      <div>
        <h3>{nome}</h3>
        <p>{spiegazione}</p>
        <p className={styles.rif}><a href={normattiva(legge, row.art, false)} target="_blank" rel="noreferrer">Legge {legge.legge}</a>, {row.art !== "1" && `art. ${row.art} `}comma {row.comma}</p>
      </div>
      <div>
        <p className={styles.conto}><strong>{row.leggi}</strong> leggi su {anni.length}, {int(row.commi)} commi</p>
        <ol className={styles.strip}>
          {anni.map((anno) => {
            const n = row.perAnno[anno] ?? 0;
            const prima = anno <= row.anno;
            return (
              <li key={anno} data-livello={prima ? undefined : livello(n)} data-prima={prima || undefined} title={prima ? `${anno}: il comma non esisteva ancora` : `${anno}: ${n} commi`}>
                <span className={styles.solaLettura}>{prima ? `${anno}: non esisteva ancora` : `${anno}: ${n} commi`}</span>
                <b aria-hidden="true">{n || ""}</b><em aria-hidden="true">{String(anno).slice(2)}</em>
              </li>
            );
          })}
        </ol>
      </div>
    </li>
  );
}

function StoriaFigure({ storia, anni }: Readonly<{ storia: Storia; anni: readonly number[] }>) {
  const max = Math.max(...storia.tappe.map((t) => t.valore));
  const segni = storia.tappe.every((t) => t.valore === 1);
  return (
    <article className={styles.storia} data-storia={storia.id}>
      <h3>{storia.titolo}</h3>
      <p>{storia.testo}</p>
      <figure>
        <figcaption>{storia.unita}. Sotto l&apos;anno, il comma</figcaption>
        <ol className={styles.tappe} data-segni={segni || undefined}>
          {anni.map((anno) => {
            const tappa = storia.tappe.find((t) => t.anno === anno);
            return (
              <li key={anno} title={tappa ? `Legge ${anno}, comma ${tappa.comma}` : `Legge ${anno}: nessun comma`}>
                <span>{tappa && <><strong>{segni ? "" : tappa.testo}</strong><b style={{ height: `${(100 * tappa.valore) / max}%` }} /></>}</span>
                <em>{anno}</em>
                <small>{tappa ? <><span className={styles.sigla}>c. </span>{tappa.comma}</> : <><span aria-hidden="true">·</span><span className={styles.solaLettura}>nessun comma</span></>}</small>
              </li>
            );
          })}
        </ol>
      </figure>
    </article>
  );
}

export default function LeggiDiBilancioPage() {
  const data = loadLeggiDiBilancio();
  const righe = righeLeggi(data);
  const anni = data.leggi.map((l) => l.anno);
  const azioni = azioniPerAnno(data);
  const leggi = new Map([...data.precedenti, ...data.leggi].map((l) => [l.anno, l]));
  const commi = sum(righe.map((r) => r.commi));
  const articolo1 = sum(righe.map((r) => r.commiArt1));
  const richiamanti = sum(righe.map((r) => r.richiamanti));
  const rinvii = azioni.find((a) => a.id === "rinvio")!;
  const quota = (r: (typeof righe)[number]) => r.richiamanti / r.commi;
  const bassa = righe.reduce((a, r) => (quota(r) < quota(a) ? r : a));
  const alta = righe.reduce((a, r) => (quota(r) > quota(a) ? r : a));
  const maxQuota = quota(alta);
  const minArt1 = Math.min(...righe.map((r) => r.commiArt1)), maxArt1 = Math.max(...righe.map((r) => r.commiArt1));
  const misure = data.bersagli.filter((b) => b.misura);
  const contabili = data.bersagli.filter((b) => !b.misura);
  const prime = misure.filter((b) => b.leggi >= 7);
  const altre = misure.filter((b) => b.leggi < 7);
  const indifferibili = misure.find((b) => commaId(b.anno, b.art, b.comma) === "2015.1.200")!;
  const riduce = azioni.find((a) => a.id === "riduce")!;
  const maxAzione = Math.max(...azioni.filter((a) => a.id !== "rinvio").flatMap((a) => a.anni));
  const primo = data.leggi[0], ultima = data.leggi[data.leggi.length - 1];
  const vicine = data.richiami.filter((r) => r.da - r.verso === 1).length;
  const lontane = data.richiami.filter((r) => r.da - r.verso >= 10).length;
  const lunga = data.leggi.reduce((a, l) => (l.commaPiuLungo[1] > a.commaPiuLungo[1] ? l : a));
  const mediane = data.leggi.map((l) => l.medianaArt1);
  const virgolette = data.richiami.filter((r) => r.virgolette).length;

  return (
    <main className={`shell ${base.report}`}>
      <nav className={base.breadcrumb} aria-label="Percorso"><Link href="/studi">Studi</Link> <span aria-hidden="true">/</span> <span>Leggi di bilancio</span></nav>
      <header className={base.hero}>
        <p className={base.eyebrow}>Leggi di bilancio dal {primo.anno} al {ultima.anno}</p>
        <h1 className={styles.titolo}>Quasi un comma su cinque delle leggi di bilancio richiama una manovra precedente</h1>
        <p className={base.dek}>
          Abbiamo letto le ultime dieci leggi di bilancio comma per comma. Su {int(commi)} commi, {int(richiamanti)} richiamano una delle manovre venute prima: per cambiarla, prorogarla, prenderle dei soldi o solo per citarla.
        </p>
        <dl className={base.stats}>
          <div><dt>Commi letti</dt><dd>{int(commi)}</dd><span>in dieci leggi, dalla {primo.legge} alla {ultima.legge}</span></div>
          <div><dt>Richiamano una manovra precedente</dt><dd>{int(richiamanti)}</dd><span>il {pct(richiamanti, commi)} dei commi</span></div>
          <div><dt>L&apos;anno con più richiami</dt><dd>{pct(alta.richiamanti, alta.commi)}</dd><span>dei commi, nella legge {alta.anno}</span></div>
          <div><dt>Stanno nell&apos;articolo 1</dt><dd>{pct(articolo1, commi)}</dd><span>dei commi: {int(articolo1)}</span></div>
        </dl>
      </header>

      <section id="mappa" className={base.section} aria-labelledby="mappa-title">
        <h2 id="mappa-title">Chi richiama chi, legge per legge</h2>
        <div className={base.prose}>
          <p>Ogni colonna è una legge di bilancio, ogni riga una legge che viene richiamata. Il numero dice quanti commi lo fanno. Scegli una casella per vedere quali.</p>
        </div>
        <Matrice dati={datiMatrice(data)} />
        <p className={base.note}>
          {int(vicine)} richiami su {int(data.richiami.length)} riguardano la legge dell&apos;anno prima, {int(lontane)} una legge di almeno dieci anni prima. Un comma che richiama due leggi conta una volta per ciascuna.
          Gli anni sono quelli del bilancio: la «legge {ultima.anno}» è la {ultima.legge}, del {date(ultima.data)}.
        </p>
      </section>

      <section id="commi" className={base.section} aria-labelledby="commi-title">
        <h2 id="commi-title">Contare gli articoli non basta: nove commi su dieci stanno nell&apos;articolo 1</h2>
        <div className={base.prose}>
          <p>
            La <a href="https://www.senato.it/istituzione/la-costituzione/parte-ii/titolo-i/sezione-ii/articolo-72" target="_blank" rel="noreferrer">Costituzione</a> dice che una legge si approva articolo per articolo. Nelle leggi di bilancio quasi tutte le misure stanno però in un articolo solo, che ha da {int(minArt1)} a {int(maxArt1)} commi.
          </p>
          <p>
            Contando gli articoli, nel {ultima.anno} quelli che richiamano una manovra precedente sono {righe[righe.length - 1].articoliRichiamanti}. Contando i commi sono {int(righe[righe.length - 1].richiamanti)}. Per questo qui contiamo i commi.
          </p>
        </div>
        <div className={`table-scroll ${base.tableScroll}`} role="region" aria-label="Articoli e commi di ogni legge di bilancio" tabIndex={0}>
          <table className={`${base.table} ${styles.leggi}`}>
            <thead>
              <tr>
                <th scope="col">Legge</th>
                <th scope="col" className={base.num}>Articoli</th>
                <th scope="col" className={base.num}>Commi</th>
                <th scope="col">Di cui nell&apos;articolo 1</th>
                <th scope="col" className={base.num}>Articoli che richiamano</th>
                <th scope="col">Commi che richiamano</th>
              </tr>
            </thead>
            <tbody>
              {righe.map((r) => (
                <tr key={r.anno} data-legge={r.anno}>
                  <th scope="row">{r.anno} <a href={normattiva(r, 1, true)} target="_blank" rel="noreferrer">{r.legge}</a></th>
                  <td className={base.num} data-label="Articoli">{r.articoli}</td>
                  <td className={base.num} data-label="Commi">{int(r.commi)}</td>
                  <td data-label="Nell'articolo 1"><span className={styles.cellaBarra}><b>{int(r.commiArt1)}</b><i aria-hidden="true"><s data-tono="neutro" style={{ width: `${(100 * r.commiArt1) / r.commi}%` }} /></i><small>{pct(r.commiArt1, r.commi)}</small></span></td>
                  <td className={base.num} data-label="Articoli che richiamano">{r.articoliRichiamanti}</td>
                  <td data-label="Commi che richiamano"><span className={styles.cellaBarra}><b>{int(r.richiamanti)}</b><i aria-hidden="true"><s style={{ width: `${(100 * quota(r)) / maxQuota}%` }} /></i><small>{pct(r.richiamanti, r.commi)}</small></span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={base.note}>
          La quota più bassa è nel {bassa.anno} ({pct(bassa.richiamanti, bassa.commi)}), la più alta nel {alta.anno} ({pct(alta.richiamanti, alta.commi)}). Le barre dei richiami sono in scala sul {alta.anno}.
          Nell&apos;articolo 1 un comma ha di solito tra {Math.min(...mediane)} e {Math.max(...mediane)} parole (valore mediano di ogni legge). Il più lungo è il comma {lunga.commaPiuLungo[0]} del {lunga.anno}: {int(lunga.commaPiuLungo[1])} parole.
        </p>
      </section>

      <section id="azioni" className={base.section} aria-labelledby="azioni-title">
        <h2 id="azioni-title">Metà dei richiami cita soltanto, l&apos;altra metà cambia qualcosa</h2>
        <div className={base.prose}>
          <p>
            Su {int(data.richiami.length)} richiami, {int(rinvii.totale)} si limitano a citare la legge precedente, per esempio per dire quali regole seguire. Gli altri fanno una o più di queste cose. I grafici hanno la stessa scala, un anno per colonna.
          </p>
        </div>
        <ul className={styles.multipli}>
          {ORDINE.map((id) => {
            const row = azioni.find((a) => a.id === id)!;
            return (
              <li key={id} data-azione={id}>
                <h3>{NOMI[id][0]} <strong>{int(row.totale)}</strong></h3>
                <Colonne anni={anni} valori={row.anni} max={maxAzione} nome={NOMI[id][0]} />
                <p>Parole cercate: {NOMI[id][1]}</p>
              </li>
            );
          })}
        </ul>
        <p className={base.note}>
          Il picco del 2025 ha una causa sola: {indifferibili.perAnno["2025"]} commi di quella legge richiamano il Fondo per esigenze indifferibili, quasi sempre per prendere da lì i soldi di una misura. Per questo i commi che tolgono soldi passano da {riduce.anni[anni.indexOf(2024)]} a {riduce.anni[anni.indexOf(2025)]}.
        </p>
      </section>

      <section id="ricorrenti" className={base.section} aria-labelledby="ricorrenti-title">
        <h2 id="ricorrenti-title">I commi che tornano quasi ogni anno</h2>
        <div className={base.prose}>
          <p>Sono i commi delle vecchie manovre richiamati dal maggior numero di leggi. Ogni casella è una legge, il numero dice quanti commi lo richiamano.</p>
        </div>
        <ol className={styles.ricorrenti}>{prime.map((row) => <Ricorrente key={commaId(row.anno, row.art, row.comma)} row={row} anni={anni} legge={leggi.get(row.anno)!} />)}</ol>
        <details className={styles.altre}>
          <summary>Altri {altre.length} commi richiamati da {RICORRENTE_DA} leggi su {anni.length}</summary>
          <ol className={styles.ricorrenti}>{altre.map((row) => <Ricorrente key={commaId(row.anno, row.art, row.comma)} row={row} anni={anni} legge={leggi.get(row.anno)!} />)}</ol>
        </details>
        <p className={base.note}>
          I collegamenti aprono il testo in vigore oggi, che può essere cambiato: il tetto ai crediti d&apos;imposta, per esempio, è stato abrogato dal decreto legislativo 141 del 2026.
          Restano fuori {contabili.length} commi citati da tutte e dieci le leggi soltanto negli articoli sui bilanci dei Ministeri, con frasi quasi uguali ogni anno: {contabili.map((c) => `art. ${c.art} comma ${c.comma} della legge ${leggi.get(c.anno)!.legge}`).join(", ")}.
        </p>
      </section>

      <section id="storie" className={base.section} aria-labelledby="storie-title">
        <h2 id="storie-title">Quattro misure seguite legge dopo legge</h2>
        <div className={styles.storie}>{STORIE.map((storia) => <StoriaFigure key={storia.id} storia={storia} anni={anni} />)}</div>
        <p className={base.note}>
          Un anno vuoto vuol dire che quella legge non contiene la misura: può averla prevista un altro atto, come è successo per la proroga dell&apos;APE sociale al 2019.
        </p>
      </section>

      <section id="metodo" className={base.section} aria-labelledby="metodo-title">
        <h2 id="metodo-title">Come abbiamo contato</h2>
        <div className={base.prose}>
          <ul>
            <li>Il testo di ogni legge è quello pubblicato in Gazzetta Ufficiale, senza le modifiche arrivate dopo. Così contiamo che cosa prevedeva ogni manovra il giorno in cui è uscita.</li>
            <li>Un comma richiama una manovra quando cita per numero una legge di bilancio, di stabilità o finanziaria dal 2001 in poi. Non contano i richiami a decreti e altre leggi, né quelli alla legge stessa.</li>
            <li>Uniamo i collegamenti inseriti da Normattiva e la lettura del testo. Le due letture sono diverse in {data.riscontro.soloLink + data.riscontro.soloTesto} casi su {int(data.richiami.length)}.</li>
            <li>Che cosa fa il richiamo lo dicono le parole della stessa frase. È una lettura automatica: può sbagliare sulle frasi lunghe e non riconosce le modifiche scritte con altre parole.</li>
            <li>In {int(virgolette)} casi la vecchia manovra è citata solo tra virgolette, cioè dentro un testo da inserire in un&apos;altra legge. Li contiamo tra quelli che citano soltanto.</li>
            <li>Nelle leggi {leggi.get(2025)!.legge} e {leggi.get(2026)!.legge} Normattiva ha unito in un blocco solo alcune decine di commi (dall&apos;815 al 900 e dal 128 al 200). Li abbiamo separati con il loro numero e abbiamo controllato che ogni articolo sia numerato senza salti.</li>
            <li>I numeri dicono quante volte le leggi si richiamano, non quanti soldi si spostano. Un comma può valere pochi euro o miliardi.</li>
          </ul>
        </div>
        <h3>Fonti</h3>
        <ul className={base.sources}>
          <li><a href="https://www.normattiva.it/" target="_blank" rel="noreferrer">Normattiva</a>, testi delle leggi in formato Akoma Ntoso, Istituto Poligrafico e Zecca dello Stato e Presidenza del Consiglio dei ministri</li>
          {data.leggi.map((l) => <li key={l.anno}><a href={normattiva(l, 1, true)} target="_blank" rel="noreferrer">Legge {l.legge}</a>, bilancio {l.anno}, pubblicata in Gazzetta Ufficiale il {date(l.gazzetta)}</li>)}
        </ul>
        <p className={base.note}>Testi controllati il {date(data.controllato)}. La manovra 2027 entrerà nel confronto quando sarà pubblicata in Gazzetta Ufficiale.</p>
        <p className={base.links}>
          <Link href="/manovra/2027">La manovra 2027 in una pagina</Link>
          <Link href="/dvns-law">Quali leggi citano quali leggi: DVNS Law</Link>
        </p>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}
