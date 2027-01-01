import Link from "next/link";

import { Colonne } from "@/components/dossier/colonne";
import dossier from "@/components/dossier/dossier.module.css";
import { miliardi, numero, uno } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { RegionCrest, RegionCrestAttribution } from "@/components/region-crest";
import { inpsCivilInvaliditySnapshot as data } from "@/lib/inps-invalidity-snapshot";
import { istatCodeOfRegion } from "@/lib/italy-regions";
import { publicPageMetadata } from "@/lib/page-metadata";

import styles from "./invalidita.module.css";

// Static page: the data are read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

export const metadata = publicPageMetadata({
  path: "/spese/invalidita",
  title: "Invalidità civile: quanto spende l'INPS",
  description: "La spesa dell'INPS per l'invalidità civile dal 2021 al 2025, le prestazioni in pagamento e le nuove pensioni regione per regione dal 2016.",
  alternates: { canonical: "/spese/invalidita" },
});

const variazione = (da: number, a: number) => 100 * (a / da - 1);
const segno = (n: number) => `${n < 0 ? "−" : "+"}${uno(Math.abs(n))}%`;
const mln = (n: number) => miliardi(n * 1e8);

export default function CivilInvalidityPage() {
  const spesa = data.spending.series;
  const ultimo = spesa.at(-1)!;
  const primo = spesa[0];
  const massimo = Math.max(...spesa.map((r) => r.amountCents));
  const { benefitsStock: vigenti, managementDetail2024: gestione, regionalNewPensions: nuove } = data;
  // The last complete year is the end of every comparison: the provisional one is drawn apart.
  const finale = nuove.years.findIndex((y) => nuove.provisionalYears.includes(y)) - 1;
  if (finale < 1) throw new Error("Invalidità: manca un anno completo da confrontare");
  const regioni = nuove.regions.map((r) => ({ ...r, codice: istatCodeOfRegion(r.region), cresce: variazione(r.values[0], r.values[finale]) })).sort((a, b) => b.cresce - a.cresce);
  const nazionale = variazione(nuove.nationalTotals[0], nuove.nationalTotals[finale]);
  const maxNuove = Math.max(...nuove.nationalTotals);
  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Quanto spendiamo per l&apos;invalidità civile</h1>
        <p>La spesa dell&apos;INPS dal {primo.year} al {ultimo.year}, le prestazioni in pagamento e le nuove pensioni regione per regione.</p>
      </header>
      <dl className="stat-strip">
        <div><dt>Spesa nel {ultimo.year}</dt><dd>{miliardi(ultimo.amountCents)}</dd><span className="stat-note">{segno(data.spending.latestChangePercent)} sul {ultimo.year - 1}</span></div>
        <div><dt>Dal {primo.year}</dt><dd>{segno(variazione(primo.amountCents, ultimo.amountCents))}</dd><span className="stat-note">{miliardi(ultimo.amountCents - primo.amountCents)} in più</span></div>
        <div><dt>Prestazioni in pagamento</dt><dd>{numero(vigenti.totalBenefits)}</dd><span className="stat-note">al 31 dicembre {vigenti.asOf.slice(0, 4)}</span></div>
        <div><dt>Nuove pensioni nel {nuove.years[finale]}</dt><dd>{numero(nuove.nationalTotals[finale])}</dd><span className="stat-note">{segno(nazionale)} dal {nuove.years[0]}</span></div>
      </dl>
      <Indice voci={[["spesa", "Spesa"], ["prestazioni", "Prestazioni"], ["nuove", "Nuove pensioni"], ["regioni", "Regioni"], ["metodo", "Fonti"]]} />

      <Sezione id="spesa" titolo={`La spesa dal ${primo.year} al ${ultimo.year}`}>
        <div className={styles.anni} role="img" aria-label={`Spesa per l'invalidità civile: ${spesa.map((r) => `${r.year} ${miliardi(r.amountCents)}`).join("; ")}`}>
          {spesa.map((r) => <span key={r.year} aria-hidden="true"><small>{uno(r.amountCents / 1e11)}</small><b style={{ height: `${(78 * r.amountCents) / massimo}%` }} /><em>{r.year}</em></span>)}
        </div>
        <p className={dossier.nota}>Miliardi di euro, senza correzione per l&apos;aumento dei prezzi.</p>
      </Sezione>

      <Sezione id="prestazioni" titolo="Accompagnamento e pensioni">
        <p>
          L&apos;indennità di accompagnamento spetta a chi non può camminare o compiere da solo gli atti quotidiani e non dipende dal reddito. La pensione di invalidità civile ha invece un limite di reddito.
        </p>
        <div className={dossier.due}>
          {[
            { titolo: `Quante sono, fine ${vigenti.asOf.slice(0, 4)}`, a: vigenti.attendanceAllowances, b: vigenti.civilInvalidityPensions, scrivi: numero },
            { titolo: "Quanto costano, 2024", a: gestione.attendanceAllowances, b: gestione.civilInvalidityPensions, scrivi: mln },
          ].map((g) => (
            <div key={g.titolo}>
              <h3 className={styles.titoletto}>{g.titolo}</h3>
              <ul className={dossier.barre}>
                {([["Indennità di accompagnamento", g.a], ["Pensioni di invalidità civile", g.b]] as const).map(([nome, v]) => (
                  <li key={nome}><span>{nome}</span><strong>{g.scrivi(v)}</strong><i><b style={{ width: `${(100 * v) / (g.a + g.b)}%` }} /></i></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className={dossier.nota}>I costi vengono dalla gestione INPS degli invalidi civili e non comprendono ciechi e sordi. La spesa totale in cima alla pagina è più ampia: le due cifre non si sommano.</p>
      </Sezione>

      <Sezione id="nuove" titolo="Le nuove pensioni ogni anno">
        <p>Nel {nuove.years[finale]} sono partite {numero(nuove.nationalTotals[finale])} nuove pensioni di invalidità civile, contro {numero(nuove.nationalTotals[0])} del {nuove.years[0]}.</p>
        <div className={styles.anni} role="img" aria-label={`Nuove pensioni: ${nuove.years.map((y, i) => `${y} ${numero(nuove.nationalTotals[i])}${i > finale ? ", dato parziale" : ""}`).join("; ")}`}>
          {nuove.years.map((y, i) => <span key={y} aria-hidden="true" data-parziale={i > finale || undefined} data-ultimo={i === finale || undefined}><small>{uno(nuove.nationalTotals[i] / 1000)}</small><b style={{ height: `${(78 * nuove.nationalTotals[i]) / maxNuove}%` }} /><em>{y}{i > finale ? "*" : ""}</em></span>)}
        </div>
        <p className={dossier.nota}>Migliaia di pensioni. * Il {nuove.years[finale + 1]} è ancora parziale.</p>
      </Sezione>

      <Sezione id="regioni" titolo={`Regione per regione, dal ${nuove.years[0]} al ${nuove.years[finale]}`}>
        <p>In {regioni.filter((r) => r.cresce > nazionale).length} regioni su {regioni.length} le nuove pensioni sono cresciute più della media, che è del {uno(nazionale)}%.</p>
        <ol className={styles.regioni}>
          {regioni.map((r) => (
            <li key={r.region} data-regione={r.region}>
              <span>{r.codice && <RegionCrest regionCode={r.codice} />}{r.region}</span>
              <Colonne anni={nuove.years.slice(0, finale + 1)} valori={r.values.slice(0, finale + 1)} nome={r.region} formato={numero} />
              <strong>{numero(r.values[finale])}<small>nel {nuove.years[finale]}</small></strong>
              <strong>{segno(r.cresce)}<small>dal {nuove.years[0]}</small></strong>
            </li>
          ))}
        </ol>
        <p className={dossier.nota}>
          Mancano {nuove.excludedRegions.join(" e ")}, dove le prestazioni sono pagate dalle autonomie locali. Ogni grafico ha la propria scala. I numeri dipendono anche da quanti abitanti ha una regione, dalla loro età e dai tempi delle pratiche.
        </p>
        <details className="data-details">
          <summary>Tutti i numeri</summary>
          <div className="table-scroll" role="region" aria-label="Nuove pensioni di invalidità civile per regione" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Regione</th>{nuove.years.map((y, i) => <th key={y} scope="col" className="num">{y}{i > finale ? "*" : ""}</th>)}</tr></thead>
              <tbody>{nuove.regions.map((r) => <tr key={r.region}><th scope="row">{r.region}</th>{r.values.map((v, i) => <td key={nuove.years[i]} className="num">{numero(v)}</td>)}</tr>)}</tbody>
              <tfoot><tr><th scope="row">Totale</th>{nuove.nationalTotals.map((v, i) => <td key={nuove.years[i]} className="num">{numero(v)}</td>)}</tr></tfoot>
            </table>
          </div>
        </details>
        <RegionCrestAttribution />
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i numeri">
        <p>
          Una persona può ricevere più prestazioni, quindi le prestazioni in pagamento sono più delle persone. Le nuove pensioni contano solo quelle iniziate nell&apos;anno, senza le indennità di accompagnamento.
          Questi totali non dicono nulla sui singoli casi.
        </p>
        <p>Tutte le pensioni italiane sono nella pagina <Link href="/spese/pensioni" prefetch={false}>Pensioni</Link>.</p>
        <Fonti
          aggiornato={data.sources.map((s) => s.observedAt.slice(0, 10)).sort().at(-1)}
          fonti={data.sources.map((s) => ({ id: s.id, nome: s.title, ente: s.owner, url: s.url, periodo: s.locator }))}
        />
        <p className={dossier.nota}><a href="/api/spese/invalidita">Scarica i dati</a>.</p>
      </Sezione>
    </main>
  );
}
