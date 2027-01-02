import Link from "next/link";

import dossier from "@/components/dossier/dossier.module.css";
import { importo, numero, uno } from "@/components/dossier/formato";
import { Collegamenti, Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { Righe, Tabella } from "@/components/economia/grafici";
import { FAMIGLIE, composizione, quota, type EntiDebito, type Famiglia, type Gruppo } from "@/lib/enti-debito-contract";
import { loadEntiDebito } from "@/lib/enti-debito-store";
import { longDate } from "@/lib/format";
import { publicPageMetadata } from "@/lib/page-metadata";
import { DocumentUnavailableError } from "@/lib/receipt-document-store";

import { Esplora } from "./esplora";
import styles from "./enti-territoriali.module.css";
import { NOMI_VOCI } from "./voci";

// One verified snapshot per instance. One URL: every choice stays in the browser.
export const dynamic = "force-dynamic";

const TITOLO = "Quanto pagano per il debito Regioni, Province e Città metropolitane";
export const metadata = publicPageMetadata({
  path: "/debito/enti-territoriali",
  image: "/og/debito-enti-territoriali.jpg",
  title: "Debito di Regioni, Province e Città metropolitane: interessi e rimborsi",
  description: "Cerca una Regione, una Provincia o una Città metropolitana: interessi pagati, prestiti rimborsati e quota sul totale dei pagamenti, dal 2024.",
  alternates: { canonical: "/debito/enti-territoriali" },
});

const SEZIONI = [["enti", "Cerca un ente"], ["tipi", "Regioni, Province, Città"], ["voci", "Mutui, titoli e derivati"], ["metodo", "Metodo e fonti"]] as const;
const FAMIGLIE_NOMI: Record<Famiglia, string> = { REGIONE: "Regioni e Province autonome", PROVINCIA: "Province", CITTA_METROP: "Città metropolitane" };
const GRUPPI_NOMI: Record<Gruppo, string> = { interessi: "Interessi", rimborsi: "Prestiti rimborsati" };
const su100 = (parte: number, totale: number) => `${uno(quota(parte, totale) ?? 0)} €`;

function Pagina({ data }: Readonly<{ data: EntiDebito }>) {
  const ultimo = data.periodi.filter((p) => p.completo).at(-1)!.anno;
  const parziale = data.periodi.find((p) => !p.completo);
  const di = (tipo: Famiglia, anno: number) => data.totali.find((t) => t.tipo === tipo && t.anno === anno)!;
  const somma = (read: "interessi" | "rimborsi" | "totale" | "enti", anno = ultimo) => data.totali.filter((t) => t.anno === anno).reduce((t, r) => t + r[read], 0);
  const periodo = (p: EntiDebito["periodi"][number]) => (p.completo ? String(p.anno) : `${p.anno}, fino al ${longDate(p.scaricato)}`);

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>{TITOLO}</h1>
        <p>Gli interessi pagati e i prestiti rimborsati da ogni ente, accanto al totale dei suoi pagamenti.</p>
      </header>
      <p className={`notice ${styles.escluso}`} data-escluso><strong>Che cosa manca</strong> Il debito delle società partecipate e quello dei Comuni non sono compresi. Chi ha debiti in una società controllata può pagare più di quanto si vede qui.</p>
      <dl className="stat-strip">
        <div><dt>Interessi pagati nel {ultimo}</dt><dd data-stat="interessi">{importo(somma("interessi"))} €</dd><span className="stat-note">{su100(somma("interessi"), somma("totale"))} ogni 100 pagati</span></div>
        <div><dt>Prestiti rimborsati nel {ultimo}</dt><dd data-stat="rimborsi">{importo(somma("rimborsi"))} €</dd><span className="stat-note">{su100(somma("rimborsi"), somma("totale"))} ogni 100 pagati</span></div>
        <div><dt>Enti</dt><dd data-stat="enti">{numero(somma("enti"))}</dd><span className="stat-note">con pagamenti registrati nel {ultimo}</span></div>
      </dl>
      <Indice voci={SEZIONI} />

      <Sezione id="enti" titolo="Cerca un ente">
        <p>Gli interessi sono il costo del debito. I rimborsi restituiscono una parte dei soldi presi in prestito e riducono il debito, quindi le due cifre restano separate.</p>
        <Esplora enti={data.enti} periodi={data.periodi.map((p) => ({ anno: p.anno, completo: p.completo, nome: periodo(p) }))} ultimo={ultimo} />
        <p className={dossier.nota} data-confronto>Le quote di due Regioni si confrontano male. In Sardegna, Friuli-Venezia Giulia, Valle d&apos;Aosta, Trento e Bolzano questi conti comprendono anche i soldi per la sanità; nelle altre non ci sono quasi. Un totale più grande fa scendere la quota.</p>
      </Sezione>

      <Sezione id="tipi" titolo="Regioni, Province e Città metropolitane">
        <p>Ogni 100 euro pagati nel {ultimo}, quanti sono andati agli interessi e quanti ai rimborsi.</p>
        <div className={dossier.due}>
          {(["interessi", "rimborsi"] as const).map((gruppo) => (
            <figure key={gruppo} data-quote={gruppo}>
              <figcaption>{GRUPPI_NOMI[gruppo]}</figcaption>
              <Righe etichetta={`${GRUPPI_NOMI[gruppo]} ogni 100 euro pagati nel ${ultimo}`} righe={FAMIGLIE.map((tipo) => { const t = di(tipo, ultimo); return { id: tipo, nome: FAMIGLIE_NOMI[tipo], valore: quota(t[gruppo], t.totale), testo: su100(t[gruppo], t.totale) }; })} />
            </figure>
          ))}
        </div>
        <p className={dossier.nota}>Gli enti hanno compiti diversi: la stessa quota non pesa allo stesso modo su una Regione e su una Provincia.</p>
        <Tabella titolo="Tutti i numeri" etichetta="Interessi, rimborsi e pagamenti per tipo di ente e anno" colonne={["Enti e periodo", "Numero di enti", "Interessi", "Prestiti rimborsati", "Totale dei pagamenti"]}
          righe={FAMIGLIE.flatMap((tipo) => data.periodi.map((p) => { const t = di(tipo, p.anno); return [`${FAMIGLIE_NOMI[tipo]}, ${periodo(p)}`, numero(t.enti), `${importo(t.interessi)} €`, `${importo(t.rimborsi)} €`, `${importo(t.totale)} €`]; }))} />
      </Sezione>

      <Sezione id="voci" titolo="Mutui, titoli e derivati">
        <p>Di che tipo di debito si tratta, per tutti gli enti insieme nel {ultimo}.</p>
        <div className={dossier.due}>
          {(["interessi", "rimborsi"] as const).map((gruppo) => (
            <figure key={gruppo} data-voci={gruppo}>
              <figcaption>{GRUPPI_NOMI[gruppo]}, milioni di euro</figcaption>
              <Righe etichetta={`${GRUPPI_NOMI[gruppo]} nel ${ultimo} per tipo di debito, in milioni di euro`} righe={composizione(data, ultimo, gruppo).map(([voce, n]) => ({ id: voce, nome: NOMI_VOCI[gruppo][voce], valore: n, testo: uno(n / 1e8) }))} />
            </figure>
          ))}
        </div>
        <p className={dossier.nota}>I derivati sono contratti legati ai tassi di interesse. Qui ci sono solo i soldi usciti: quelli eventualmente incassati non compaiono, quindi la cifra non è il costo netto del contratto.</p>
      </Sezione>

      <Sezione id="metodo" titolo="Metodo e fonti">
        <ul className={styles.metodo}>
          <li><strong>Che cosa contiamo.</strong> I soldi usciti dalla cassa di ogni ente, registrati in SIOPE. Gli interessi sono i codici 1.07, i rimborsi i codici del titolo 4.</li>
          <li><strong>Che cosa non dicono.</strong> Non è quanto debito resta da pagare. Un rimborso alto può dipendere da un prestito chiuso in anticipo o sostituito con un altro.</li>
          <li><strong>La quota</strong> è calcolata sul totale dei pagamenti dell&apos;ente, comprese le somme che incassa e gira ad altri. Non è calcolata sulle entrate.</li>
          <li><strong>«n.d.»</strong> indica che SIOPE non ha pagamenti con quei codici. Non vuol dire che l&apos;ente non abbia debiti.</li>
          {parziale && <li><strong>Il {parziale.anno}</strong> arriva al {longDate(parziale.scaricato)}, giorno in cui abbiamo scaricato i dati. Molte rate scadono a dicembre, quindi non va confrontato con un anno intero.</li>}
          <li><strong>Enti nuovi e cessati.</strong> In Sardegna nel 2025 sono cambiate alcune Province: ogni ente compare solo negli anni in cui ha pagato qualcosa.</li>
          <li><strong>Le somme</strong> per tipo di ente comprendono anche i rimborsi da un ente pubblico a un altro.</li>
          <li><strong>I controlli.</strong> Totali e rimborsi coincidono con quelli delle schede degli enti sul sito. La fonte può correggere i dati già pubblicati.</li>
        </ul>
        <Fonti fonti={data.fonti} aggiornato={data.observedAt} nota="La fonte non indica una licenza." />
        <h3>Per continuare</h3>
        <Collegamenti voci={[
          { href: "/debito", nome: "Debito pubblico", testo: "Quanto deve l'Italia nel suo insieme, a chi e con quali scadenze" },
          { href: "/partecipazioni/societa", nome: "Società partecipate", testo: "Risultati, soci pubblici e pagamenti degli enti, società per società" },
          { href: "/enti", nome: "Registro enti", testo: "Tutti i pagamenti di ogni ente, mese per mese" },
        ]} />
        <p className={dossier.nota}>I dati completi sono anche nel <Link href="/dati" prefetch={false}>catalogo</Link>, con una riga per ogni ente, mese e codice.</p>
      </Sezione>
    </main>
  );
}

export default async function DebitoEntiTerritorialiPage() {
  let data: EntiDebito;
  try {
    data = await loadEntiDebito();
  } catch (error) {
    if (!(error instanceof DocumentUnavailableError)) throw error;
    return (
      <main className="shell page">
        <header className="page-intro"><h1>{TITOLO}</h1><p role="status">I dati non sono disponibili in questo momento. Riprova tra qualche minuto.</p></header>
      </main>
    );
  }
  return <Pagina data={data} />;
}
