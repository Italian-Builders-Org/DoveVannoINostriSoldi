import Link from "next/link";

import dossier from "@/components/dossier/dossier.module.css";
import { uno } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { Andamento, Griglia, Righe, Serie, Tabella } from "@/components/economia/grafici";
import { publicPageMetadata } from "@/lib/page-metadata";
import { getTaxWedgeView } from "@/lib/tax-wedge";

import styles from "./cuneo-fiscale.module.css";

// Static page: the data are read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

export const metadata = publicPageMetadata({
  path: "/cuneo-fiscale",
  title: "Cuneo fiscale: quanto pesano tasse e contributi sul lavoro",
  description:
    "Di 100 euro spesi per un dipendente, quanti arrivano in busta paga e quanti vanno in tasse e contributi. Il cuneo fiscale italiano dal 2000 e il confronto con Francia, Germania e Spagna.",
  alternates: { canonical: "/cuneo-fiscale" },
});

const pct = (n: number) => `${uno(n)}%`;
const euro = (n: number) => `${uno(n)} €`;

export default function TaxWedgePage() {
  const view = getTaxWedgeView();
  const { history, latest, comparison, peerSeries } = view;
  const [primo, ultimo] = [history[0], history.at(-1)!];
  const anni = history.map((r) => r.year);
  const { netto, imposta, contributiLavoratore, contributiDatore } = ultimo.su100;
  const parti = [
    { id: "netto", nome: "Stipendio netto", valore: netto, nota: "quello che arriva al lavoratore" },
    { id: "imposta", nome: "Imposta sul reddito", valore: imposta, nota: "trattenuta dallo stipendio" },
    { id: "lavoratore", nome: "Contributi del lavoratore", valore: contributiLavoratore, nota: "trattenuti dallo stipendio" },
    { id: "datore", nome: "Contributi del datore di lavoro", valore: contributiDatore, nota: "pagati in più dall'azienda" },
  ];
  const media = comparison.find((r) => r.kind === "aggregate")!;
  const massimo = history.reduce((m, r) => (r.taxWedge > m.taxWedge ? r : m));
  const minimo = history.reduce((m, r) => (r.taxWedge < m.taxWedge ? r : m));
  const minimoContributi = history.reduce((m, r) => (r.employeeSsc < m.employeeSsc ? r : m));
  const dopo = history.find((r) => r.year === minimoContributi.year + 1);
  const { source } = view.metadata;

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Quanto pesano tasse e contributi sul lavoro</h1>
        <p>Il cuneo fiscale è la parte del costo di un dipendente che va in tasse e contributi. Qui si riferisce a una persona sola, senza figli, con lo stipendio medio.</p>
      </header>
      <dl className="stat-strip">
        <div><dt>Cuneo fiscale {latest.year}</dt><dd data-testid="tax-wedge-rate">{pct(latest.taxWedge)}</dd><span className="stat-note">del costo del lavoro</span></div>
        <div><dt>In busta paga</dt><dd>{euro(netto)}</dd><span className="stat-note">ogni 100 € spesi dall&apos;azienda</span></div>
        <div><dt>Media dei paesi OCSE</dt><dd>{pct(media.taxWedge)}</dd><span className="stat-note">{media.year}, stesso tipo di lavoratore</span></div>
        <div><dt>Con uno stipendio più basso</dt><dd>{pct(latest.lowWageTaxWedge)}</dd><span className="stat-note">al 67% dello stipendio medio</span></div>
      </dl>
      <Indice voci={[["cento", "100 euro di costo"], ["anni", "Dal 2000"], ["parti", "Tasse e contributi"], ["stipendi", "Stipendi bassi"], ["europa", "Europa"], ["metodo", "Fonti"]]} />

      <Sezione id="cento" titolo="Dove vanno 100 euro di costo del lavoro">
        <p>Quando un&apos;azienda spende 100 euro per un dipendente con lo stipendio medio, {euro(netto)} arrivano in busta paga e {euro(100 - netto)} vanno in tasse e contributi.</p>
        <div className={styles.cento} role="img" aria-label={parti.map((p) => `${p.nome} ${euro(p.valore)}`).join("; ")} data-testid="tax-wedge-components">
          {parti.map((p) => <i key={p.id} data-parte={p.id} style={{ width: `${p.valore}%` }} title={`${p.nome}: ${euro(p.valore)}`} />)}
        </div>
        <ul className={styles.parti}>
          {parti.map((p) => <li key={p.id}><i data-parte={p.id} aria-hidden="true" /><span>{p.nome}<small>{p.nota}</small></span><strong>{euro(p.valore)}</strong></li>)}
        </ul>
        <p className={dossier.nota}>Calcolo sui dati OCSE del {latest.year}, che danno ogni voce in percentuale dello stipendio lordo.</p>
      </Sezione>

      <Sezione id="anni" titolo={`Il cuneo dal ${primo.year} al ${ultimo.year}`}>
        <p>Era il {pct(primo.taxWedge)} nel {primo.year}. Ha toccato il massimo nel {massimo.year} ({pct(massimo.taxWedge)}) e il minimo nel {minimo.year} ({pct(minimo.taxWedge)}).</p>
        <Andamento cifre="largo" etichetta="Cuneo fiscale in Italia" scrivi={pct} cifra={uno} punti={history.map((r) => ({ id: String(r.year), nome: String(r.year), sotto: r.year % 5 === 0 ? String(r.year) : undefined, valore: r.taxWedge }))} />
        <p className={dossier.nota}>Percentuale del costo del lavoro.</p>
      </Sezione>

      <Sezione id="parti" titolo="Le tre parti del cuneo">
        <Griglia>
          <Serie titolo="Imposta sul reddito" cifra={pct(latest.incomeTax)} nota={`dello stipendio lordo, ${latest.year}`} anni={anni} valori={history.map((r) => r.incomeTax)} formato={pct} />
          <Serie titolo="Contributi del lavoratore" cifra={pct(latest.employeeSsc)} nota={`dello stipendio lordo, ${latest.year}`} anni={anni} valori={history.map((r) => r.employeeSsc)} formato={pct} />
          <Serie titolo="Contributi del datore di lavoro" cifra={pct(latest.employerSsc)} nota={`dello stipendio lordo, ${latest.year}`} anni={anni} valori={history.map((r) => r.employerSsc)} formato={pct} />
        </Griglia>
        <p className={dossier.nota}>
          Ogni grafico ha la propria scala e parte da zero. I contributi del lavoratore toccano il minimo nel {minimoContributi.year}, al {pct(minimoContributi.employeeSsc)}{dopo && `; nel ${dopo.year} sono al ${pct(dopo.employeeSsc)}`}.
        </p>
        <Tabella
          titolo="Tutti gli anni" etichetta="Cuneo fiscale in Italia e sue parti, per anno"
          colonne={["Anno", "Cuneo, % del costo del lavoro", "Imposta, % del lordo", "Contributi del lavoratore, % del lordo", "Contributi del datore, % del lordo", "Cuneo con stipendio al 67% della media"]}
          righe={history.map((r) => [String(r.year), pct(r.taxWedge), pct(r.incomeTax), pct(r.employeeSsc), pct(r.employerSsc), pct(r.lowWageTaxWedge)]).reverse()}
        />
      </Sezione>

      <Sezione id="stipendi" titolo="Chi guadagna meno">
        <p>
          Con uno stipendio pari al 67% di quello medio il cuneo è del {pct(latest.lowWageTaxWedge)}, {uno(latest.taxWedge - latest.lowWageTaxWedge)} punti in meno. Nel {primo.year} la differenza era di {uno(primo.taxWedge - primo.lowWageTaxWedge)} punti.
        </p>
        <Andamento cifre="largo" etichetta="Cuneo fiscale con uno stipendio al 67% della media" scrivi={pct} cifra={uno} massimo={[massimo.taxWedge, 0]} punti={history.map((r) => ({ id: String(r.year), nome: String(r.year), sotto: r.year % 5 === 0 ? String(r.year) : undefined, valore: r.lowWageTaxWedge }))} />
        <p className={dossier.nota}>Percentuale del costo del lavoro. La scala è la stessa del grafico sullo stipendio medio.</p>
      </Sezione>

      <Sezione id="europa" titolo="Francia, Germania e Spagna">
        <p>Cuneo fiscale del {media.year} per lo stesso tipo di lavoratore.</p>
        <Righe etichetta={`Cuneo fiscale nel ${media.year}`} righe={comparison.toSorted((a, b) => b.taxWedge - a.taxWedge).map((r) => ({ id: r.geo, nome: r.label, valore: r.taxWedge, testo: pct(r.taxWedge), scelto: r.geo === "ITA" }))} />
        <p className={dossier.nota}>La media OCSE comprende anche paesi fuori dall&apos;Europa.</p>
        <Tabella
          titolo={`Dal ${peerSeries[0].serie[0].year} al ${media.year}`} etichetta="Cuneo fiscale per paese e anno"
          colonne={["Anno", ...peerSeries.map((p) => p.label)]}
          righe={peerSeries[0].serie.map((r, i) => [String(r.year), ...peerSeries.map((p) => pct(p.serie[i].taxWedge))]).reverse()}
        />
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i numeri">
        <p>
          L&apos;OCSE calcola il cuneo applicando le regole fiscali di ogni paese a lavoratori tipo. Lo stipendio di una persona reale può avere detrazioni, bonus o contratti diversi e dare un risultato diverso.
          Il cuneo si misura sul costo del lavoro, cioè lo stipendio lordo più i contributi del datore; le sue parti sono pubblicate in percentuale del solo lordo.
        </p>
        <p>
          Per seguire una singola busta paga c&apos;è il <Link href="/busta-paga" prefetch={false}>contatore busta paga</Link>. I redditi dichiarati nei comuni sono nella pagina <Link href="/territori/irpef" prefetch={false}>IRPEF</Link>.
        </p>
        <Fonti
          aggiornato={source.acquisition.checkedAt}
          fonti={[
            { id: "dati", nome: "Tasse e contributi sul lavoro, dati per paese", ente: "OCSE", url: source.dataExplorerUrl, periodo: `${primo.year}-${ultimo.year}` },
            { id: "studio", nome: source.publication.title, ente: "OCSE", url: source.publication.doi, periodo: "metodo e definizioni" },
          ]}
        />
      </Sezione>
    </main>
  );
}
