import dossier from "@/components/dossier/dossier.module.css";
import { euro, importo, miliardi, pct } from "@/components/dossier/formato";
import { Missione } from "@/components/funzione/bilancio";
import { PaginaFunzione } from "@/components/funzione/pagina";
import { longDate } from "@/lib/format";
import { istatEpeaData, istatEpeaMetadata } from "@/lib/istat-epea-snapshot";
import { buildEpeaView, EPEA_YEARS, type EpeaSector } from "@/lib/istat-epea-view";
import { publicPageMetadata } from "@/lib/page-metadata";

import styles from "./ambiente.module.css";

// Static page: the data are read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

export const metadata = publicPageMetadata({
  path: "/spese/ambiente",
  title: "Quanto spende l'Italia per l'ambiente",
  description: "Spesa pubblica per rifiuti, depurazione, inquinamento e natura dal 2014 al 2024, confronto europeo e spesa di imprese e famiglie per la protezione dell'ambiente.",
  alternates: { canonical: "/spese/ambiente" },
});

const VOCI = {
  GF0501: { nome: "Rifiuti", spiega: "Raccolta, trattamento e smaltimento, pulizia delle strade." },
  GF0502: { nome: "Acque reflue", spiega: "Fognature e depurazione." },
  GF0503: { nome: "Riduzione dell'inquinamento", spiega: "Protezione di aria, suolo e acque, riduzione del rumore." },
  GF0504: { nome: "Natura e paesaggio", spiega: "Parchi, riserve, specie e habitat." },
  GF0505: { nome: "Ricerca e sviluppo", spiega: "Ricerca applicata alla protezione dell'ambiente." },
  GF0506: { nome: "Altre spese", spiega: "Amministrazione e attività che non rientrano nelle altre voci." },
};
const CHI = [["S1K", "Imprese"], ["S13_15", "Enti pubblici e non profit"], ["S14", "Famiglie"]] as const satisfies readonly (readonly [EpeaSector, string])[];
const ANNO = EPEA_YEARS[EPEA_YEARS.length - 1];

export default function AmbientePage() {
  const leggi = (settore: EpeaSector) => {
    const v = buildEpeaView(istatEpeaData.rows, ANNO, settore);
    const presente = (n: number | null) => { if (n === null) throw new Error(`Ambiente: dato assente per ${settore}`); return n; };
    return { anni: v.history.map((h) => presente(h.amountCents)), classi: v.classes.map((c) => ({ ...c, valore: presente(c.amountCents) })) };
  };
  const totale = leggi("S1");
  const chi = CHI.map(([id, nome]) => ({ id, nome, ...leggi(id) }));
  const u = EPEA_YEARS.length - 1;
  const classi = totale.classi.map((c, i) => ({ ...c, parti: chi.map((s) => ({ id: s.id, nome: s.nome, valore: s.classi[i].valore })) })).sort((a, b) => b.valore - a.valore);
  return (
    <PaginaFunzione
      codice="GF05"
      titolo="Quanto spendiamo per l'ambiente"
      sommario="Rifiuti, depurazione, inquinamento e natura: la spesa pubblica dal 2014 al 2024, il confronto con gli altri paesi europei e quanto spendono imprese e famiglie."
      inBreve="la protezione dell'ambiente"
      voci={VOCI}
      altra={{ nome: `Spesa di tutta l'economia ${ANNO}`, valore: miliardi(totale.anni[u]), nota: "enti pubblici, imprese e famiglie, Istat" }}
      extra={{ id: "chi", indice: "Imprese e famiglie", titolo: "Quanto spendono imprese e famiglie", contenuto: <>
        <p>
          Nel {ANNO} l&apos;Italia ha speso {miliardi(totale.anni[u])} per proteggere l&apos;ambiente: il {pct(chi[0].anni[u], totale.anni[u])} lo hanno pagato le imprese
          e il {pct(chi[2].anni[u], totale.anni[u])} le famiglie. Nel {EPEA_YEARS[0]} il totale era {miliardi(totale.anni[0])}.
        </p>
        <dl className={styles.chi}>{chi.map((s) => <div key={s.id} data-chi={s.id}><dt>{s.nome}</dt><dd>{importo(s.anni[u])}</dd></div>)}</dl>
        <ol className={styles.classi} data-classi>
          {classi.map((c) => (
            <li key={c.code}><span>{NOMI[c.code]}</span><strong>{importo(c.valore)}</strong>
              <i role="img" aria-label={c.parti.map((p) => `${p.nome} ${importo(p.valore)}`).join(", ")}>
                {c.parti.map((p) => <b key={p.id} data-chi={p.id} title={`${p.nome}: ${importo(p.valore)}`} style={{ width: `${(100 * p.valore) / classi[0].valore}%` }} />)}
              </i></li>
          ))}
        </ol>
        <details className="data-details">
          <summary>Gli importi anno per anno</summary>
          <div className="table-scroll" role="region" aria-label="Spesa per l'ambiente di imprese, famiglie ed enti" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Anno</th>{chi.map((s) => <th key={s.id} scope="col" className="num">{s.nome}</th>)}<th scope="col" className="num">Totale</th></tr></thead>
              <tbody>{EPEA_YEARS.map((y, i) => <tr key={y}><th scope="row">{y}</th>{chi.map((s) => <td key={s.id} className="num">{euro(s.anni[i])}</td>)}<td className="num">{euro(totale.anni[i])}</td></tr>).reverse()}</tbody>
            </table>
          </div>
        </details>
        <p className={dossier.nota}>
          Conti ambientali dell&apos;Istat, che seguono regole diverse da quelle della spesa per funzione: gli importi non si sommano e il totale degli enti pubblici non coincide.
          {" "}<a href={`/api/spese/istat-epea?anno=${ANNO}`}>Scarica i dati</a>.
        </p>
      </> }}
      bilancio={<>
        <p>Lo Stato finanzia l&apos;ambiente soprattutto con la missione Sviluppo sostenibile. La raccolta dei rifiuti è a carico dei Comuni, che la coprono con la tassa sui rifiuti.</p>
        <Missione missione="Sviluppo sostenibile e tutela del territorio e dell'ambiente" nome="Sviluppo sostenibile e tutela del territorio" />
        <p className={dossier.nota}>Miliardi di euro autorizzati a inizio anno.</p>
      </>}
      metodo={<p>Gli incentivi all&apos;energia e alle ristrutturazioni stanno in altre funzioni. L&apos;importo della spesa non misura la qualità dell&apos;ambiente.</p>}
      fonti={[{ id: "istat", nome: "Spese per la protezione dell'ambiente", ente: "Istat", url: istatEpeaMetadata.source.url, periodo: `${EPEA_YEARS[0]}-${ANNO}, dati scaricati il ${longDate(istatEpeaMetadata.source.acquiredAt)}` }]}
    />
  );
}

const NOMI: Readonly<Record<string, string>> = {
  CEPA1: "Aria e clima", CEPA2: "Acque reflue", CEPA3: "Rifiuti", CEPA4: "Suolo e acque", CEPA5: "Rumore", CEPA6: "Natura e paesaggio", CEPA7_9: "Radiazioni, ricerca e altro",
};
