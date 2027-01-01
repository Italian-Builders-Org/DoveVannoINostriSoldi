import Link from "next/link";

import dossier from "@/components/dossier/dossier.module.css";
import { uno } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { BILANCIO_STATO } from "@/lib/bilancio-stato-data";
import { longDate } from "@/lib/format";
import { publicPageMetadata } from "@/lib/page-metadata";
import { spesaPerLegislatura } from "@/lib/spesa-legislature";

import styles from "./legislature.module.css";

// Static page: the accounts are stored with the site, so it stays readable when the source is offline.
export const dynamic = "force-static";

export const metadata = publicPageMetadata({
  path: "/stato/legislature",
  title: "Spesa dello Stato per legislatura",
  description:
    "I pagamenti dello Stato dal 2015 al 2025 divisi per legislatura: totale, spesa senza debito, rapporto con il PIL e confronto con l'ultimo anno prima del voto.",
});

const segno = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${uno(Math.abs(n))}`;

export default function StateSpendingLegislaturePage() {
  const { anni, cicli } = spesaPerLegislatura();
  const conPrimaria = anni.filter((a) => a.primaria !== null) as (typeof anni[number] & { primaria: number })[];
  const [primo, ultimo] = [conPrimaria[0], conPrimaria.at(-1)!];
  const massimo = Math.max(...conPrimaria.map((a) => a.primaria));
  const picco = conPrimaria.reduce((m, a) => (a.primaria / a.pil > m.primaria / m.pil ? a : m));
  const quota = (a: { primaria: number; pil: number }) => uno((100 * a.primaria) / a.pil);
  const chiusi = cicli.filter((c) => c.ultimo);
  const fonti = BILANCIO_STATO.sources.filter((f) => f.id !== "openbdap-entrate");

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Quanto ha speso lo Stato in ogni legislatura</h1>
        <p>I pagamenti del bilancio dello Stato dal {anni[0].anno} al {ultimo.anno}, divisi per legislatura, con il confronto tra l&apos;ultimo anno prima del voto e gli altri.</p>
      </header>

      <div className="stat-strip">
        <div>
          <span className="stat-label">Pagato nel {ultimo.anno}</span>
          <strong className="stat-value">{uno(ultimo.totale)} miliardi</strong>
          <span className="stat-note">compresi interessi e prestiti restituiti</span>
        </div>
        <div>
          <span className="stat-label">Senza il debito</span>
          <strong className="stat-value">{uno(ultimo.primaria)} miliardi</strong>
          <span className="stat-note">erano {uno(primo.primaria)} nel {primo.anno}</span>
        </div>
        <div>
          <span className="stat-label">Su 100 euro di PIL</span>
          <strong className="stat-value">{quota(ultimo)} €</strong>
          <span className="stat-note">senza il debito, nel {ultimo.anno}</span>
        </div>
        <div>
          <span className="stat-label">Anno più alto sul PIL</span>
          <strong className="stat-value">{picco.anno}</strong>
          <span className="stat-note">{quota(picco)} € ogni 100 di PIL</span>
        </div>
      </div>

      <Indice voci={[["anni", "Anno per anno"], ["voto", "Prima del voto"], ["tabella", "Tutti i numeri"], ["fonti", "Fonti"]]} />

      <Sezione id="anni" titolo="La spesa anno per anno">
        <p>Pagamenti senza interessi e prestiti restituiti, in miliardi di euro dell&apos;anno. Le colonne chiare sono gli anni in cui si è votato: appartengono a due legislature.</p>
        <div
          className={styles.anni}
          role="img"
          aria-label={`Pagamenti dello Stato senza il debito, miliardi di euro: ${conPrimaria.map((a) => `${a.anno} ${uno(a.primaria)}${a.elezioni ? ", anno di elezioni" : ""}`).join("; ")}`}
        >
          {conPrimaria.map((a, i) => (
            <span key={a.anno} aria-hidden="true" data-voto={a.elezioni || undefined} data-inizio={(i > 0 && a.legislatura !== conPrimaria[i - 1].legislatura) || undefined} title={`${a.anno}: ${uno(a.primaria)} miliardi, ${quota(a)} € ogni 100 di PIL`}>
              <small>{uno(a.primaria)}</small>
              <b style={{ height: `${(82 * a.primaria) / massimo}%` }} />
              <em>{a.anno}</em>
              <i>{a.elezioni ? "voto" : a.legislatura}</i>
            </span>
          ))}
        </div>
        <p className={dossier.nota}>I valori non sono corretti per l&apos;inflazione: con prezzi più alti la spesa in euro cresce anche a parità di servizi. Per questo la tabella riporta anche il rapporto con il PIL. Nel 2020 e nel 2021 la spesa comprende le misure per la pandemia, che i totali non separano.</p>
      </Sezione>

      <Sezione id="voto" titolo="L’ultimo anno prima del voto">
        <p>Per le due legislature concluse, il totale pagato nell&apos;ultimo anno intero e la media degli altri anni interi disponibili.</p>
        <div className={dossier.due}>
          {chiusi.map((c) => {
            const scala = Math.max(c.ultimo!.totale, c.mediaAltri!);
            const altri = c.anni.slice(0, -1).map((a) => a.anno);
            return (
              <article key={c.legislatura.number} data-legislatura={c.legislatura.number}>
                <h3 className={styles.nome}>{c.legislatura.number} legislatura</h3>
                <p className={dossier.nota}>Dal {longDate(c.legislatura.startDate)} al {longDate(c.legislatura.endDate!)}</p>
                <ul className={dossier.barre}>
                  <li><span>{c.ultimo!.anno}, ultimo anno prima del voto</span><strong>{uno(c.ultimo!.totale)} miliardi</strong><i aria-hidden="true"><b style={{ width: `${(100 * c.ultimo!.totale) / scala}%` }} /></i></li>
                  <li><span>Media {altri.join(altri.length === 2 ? " e " : ", ")}</span><strong>{uno(c.mediaAltri!)} miliardi</strong><i aria-hidden="true"><b style={{ width: `${(100 * c.mediaAltri!) / scala}%` }} /></i></li>
                </ul>
                <p>Differenza: <strong>{segno(c.differenza!)} miliardi</strong> ({segno((100 * c.differenza!) / c.mediaAltri!)}%).</p>
              </article>
            );
          })}
        </div>
        <p>Due legislature sono poche per ricavare una regola. La spesa può salire per l&apos;inflazione, per nuovi compiti o per un&apos;emergenza, e il confronto non dice quale di queste cause abbia pesato.</p>
        <p>La XIX legislatura è in corso: i suoi anni interi sono nella tabella, il confronto si potrà fare dopo il voto.</p>
      </Sezione>

      <Sezione id="tabella" titolo="Tutti i numeri">
        <div className="table-scroll" role="region" aria-label="Pagamenti dello Stato per anno e legislatura" tabIndex={0}>
          <table className="table">
            <caption>Miliardi di euro pagati nell&apos;anno, compresi i conti arretrati</caption>
            <thead><tr><th scope="col">Anno</th><th scope="col">Legislatura</th><th scope="col" className="num">Totale</th><th scope="col" className="num">Senza il debito</th><th scope="col" className="num">Senza il debito, ogni 100 € di PIL</th></tr></thead>
            <tbody>
              {anni.map((a) => (
                <tr key={a.anno}>
                  <th scope="row">{a.anno}</th>
                  <td>{a.legislatura ?? "Anno di elezioni"}</td>
                  <td className="num">{uno(a.totale)}</td>
                  <td className="num">{a.primaria === null ? "Non pubblicato" : uno(a.primaria)}</td>
                  <td className="num">{a.primaria === null ? "Non calcolabile" : quota({ primaria: a.primaria, pil: a.pil })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={dossier.nota}>Una legislatura è abbinata solo agli anni interi in cui è stata in carica. Il PIL è quello a prezzi correnti della pagina <Link href="/pil">PIL italiano</Link>.</p>
      </Sezione>

      <Sezione id="fonti" titolo="Fonti">
        <Fonti
          fonti={[
            ...fonti.map((f) => ({ id: f.id, nome: f.label, ente: f.owner, url: f.url, periodo: f.id.includes("2025") ? "2016-2025" : "2015" })),
            ...cicli.map((c) => ({ id: c.legislatura.number, nome: c.legislatura.source.label, ente: "Camera dei deputati", url: c.legislatura.source.url, periodo: "date della legislatura" })),
          ]}
          aggiornato={BILANCIO_STATO.observedAt}
        />
      </Sezione>
    </main>
  );
}
