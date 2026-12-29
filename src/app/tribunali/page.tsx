import dossier from "@/components/dossier/dossier.module.css";
import { numero, uno } from "@/components/dossier/formato";
import { Collegamenti, Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { Andamento, Griglia, Tabella, conSegno, variazione } from "@/components/economia/grafici";
import { publicPageMetadata } from "@/lib/page-metadata";
import { DocumentUnavailableError } from "@/lib/receipt-document-store";
import { AREE, CONTENZIOSO, PERIODI, calo, righeUffici, schede, smaltite, type Materia, type Misura, type Tipo, type Tribunali } from "@/lib/tribunali-contract";
import { loadTribunali } from "@/lib/tribunali-store";

import { Esplora } from "./esplora";
import styles from "./tribunali.module.css";

// One verified snapshot per instance. One URL: every choice stays in the browser.
export const dynamic = "force-dynamic";

const TITOLO = "Quanto tempo serve ai tribunali";
export const metadata = publicPageMetadata({
  path: "/tribunali",
  image: "/og/tribunali.jpg",
  title: "Tempi dei tribunali: durata e cause aperte, ufficio per ufficio",
  description: "Cerca il tuo tribunale o la tua corte d'appello: giorni per chiudere le cause civili e penali, cause aperte e arretrato dal 2019 a giugno 2026.",
  alternates: { canonical: "/tribunali" },
});

const PRIMO = 0, ANNO = PERIODI.indexOf("2025"), OGGI = PERIODI.length - 1;
const etichetta = (p: string) => (p === "2026-S1" ? "giu 26" : p);
const nomePeriodo = (p: string) => (p === "2026-S1" ? "Gennaio-giugno 2026" : p);
const punti = (serie: readonly Misura[], quale: "giorni" | "arretrato") => PERIODI.map((p, i) => ({ id: p, nome: nomePeriodo(p), sotto: etichetta(p), valore: serie[i][quale] }));
const SEZIONI = [["uffici", "Cerca un ufficio"], ["anni", "Dal 2019 a oggi"], ["territori", "Nord e Sud"], ["vecchie", "Cause vecchie"], ["durata", "Durata effettiva"], ["metodo", "Metodo e fonti"]] as const;
const GRADI: readonly (readonly [Tipo, Materia, string])[] = [
  ["tribunale", "civile", "Tribunali, civile"], ["tribunale", "penale", "Tribunali, penale"], ["appello", "civile", "Corti d'appello, civile"], ["appello", "penale", "Corti d'appello, penale"],
];
/** Reductions agreed with the European Union for June 2026, against 2019 for the days. */
const OBIETTIVI = { civile: 40, penale: 25, vecchie: 90 } as const;

/** A share from zero to 100 with a mark where the target is. */
function Obiettivo({ nome, valore, obiettivo, nota, segno = "−" }: Readonly<{ nome: string; valore: number; obiettivo: number; nota: string; segno?: "−" | "" }>) {
  return (
    <li data-raggiunto={valore >= obiettivo || undefined}>
      <span>{nome}</span><strong>{segno}{uno(valore)}%</strong>
      <i aria-hidden="true"><b style={{ width: `${valore}%` }} /><u style={{ left: `${obiettivo}%` }} /></i>
      <small>{segno && `Obiettivo −${obiettivo}%. `}{nota}</small>
    </li>
  );
}

/** Where new disputes outran the closed ones: the days grow even when the office closes as many cases as before. */
function sorpassi(data: Tribunali) {
  const anni = [data.anniFlussi.indexOf(2019), data.anniFlussi.length - 1];
  return data.uffici.filter((u) => u.tipo === "tribunale").map((u) => {
    const own = data.flussi.filter((f) => f.ufficio === u.id && CONTENZIOSO.includes(f.materia as never));
    const somma = (nome: "arrivate" | "chiuse" | "mancanti", at: number) => own.reduce((t, f) => t + f[nome][at], 0);
    return { u, arrivate: anni.map((i) => somma("arrivate", i)), chiuse: anni.map((i) => somma("chiuse", i)) };
  });
}

function Studio({ data }: Readonly<{ data: Tribunali }>) {
  const civile = data.totale("tribunale", "civile"), penale = data.totale("tribunale", "penale"), appello = data.totale("appello", "civile");
  const righe = righeUffici(data), tutte = schede(data), prima = tutte.find((s) => s.id === "tribunale-roma") ?? tutte[0];
  const italia = Object.fromEntries(GRADI.map(([tipo, materia]) => [`${tipo}-${materia}`, data.totale(tipo, materia).map((m) => m.giorni)]));
  const flussi = sorpassi(data), arrivate = flussi.reduce((t, f) => t + f.arrivate[1], 0), chiuse = flussi.reduce((t, f) => t + f.chiuse[1], 0);
  const lontani = [...flussi].sort((a, b) => a.chiuse[1] / a.arrivate[1] - b.chiuse[1] / b.arrivate[1]).slice(0, 5);
  const venezia = flussi.find((f) => f.u.nome === "Venezia");
  const aree = AREE.map((nome) => ({ nome, serie: data.totale("tribunale", "civile", nome) }));
  const scalaAree: [number, number] = [Math.max(...aree.flatMap((a) => a.serie.map((m) => m.giorni!))), 0];
  const inRitardo = (["tribunale", "appello"] as const).map((tipo) => data.uffici.filter((u) => u.tipo === tipo).map((u) => ({ u, quota: smaltite(u.civile[OGGI])!, restano: u.civile[OGGI].residui2026! })).filter((r) => r.quota < OBIETTIVI.vecchie).sort((a, b) => a.quota - b.quota));
  const durata = (tipo: Tipo) => data.durate.find((d) => d.livello === "Italia" && d.tipo === tipo && d.materia === "Civile ordinario")!;
  const [dTribunali, dAppello] = [durata("tribunale"), durata("appello")], d19 = data.anniDurata.indexOf(2019), dUltimo = data.anniDurata.at(-1)!;
  const cresciute = data.durate.filter((d) => d.livello === "ufficio" && d.tipo === "tribunale" && d.materia === "Civile ordinario" && d.giorni.at(-1)! > d.giorni[d19]).length;
  const tribunali = righe.filter((r) => r.tipo === "tribunale").length, corti = righe.length - tribunali;
  const migliorati = data.uffici.filter((u) => u.tipo === "tribunale" && u.civile[ANNO].giorni! < u.civile[PRIMO].giorni!).length;
  const area = (nome: string) => aree.find((a) => a.nome === nome)!.serie;

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>{TITOLO}</h1>
        <p>I giorni che servirebbero a ogni ufficio per chiudere le cause aperte, se continuasse a chiuderne quante ne ha chiuse nell&apos;ultimo periodo. Cerca il tuo tra {tribunali} tribunali e {corti} corti d&apos;appello.</p>
      </header>
      <dl className="stat-strip">
        <div><dt>Cause civili, tribunali</dt><dd data-stat="civile">{numero(civile[ANNO].giorni!)} giorni</dd><span className="stat-note">nel 2025, erano {numero(civile[PRIMO].giorni!)} nel 2019</span></div>
        <div><dt>Processi penali, tribunali</dt><dd data-stat="penale">{numero(penale[ANNO].giorni!)} giorni</dd><span className="stat-note">nel 2025, erano {numero(penale[PRIMO].giorni!)} nel 2019</span></div>
        <div><dt>Cause civili aperte</dt><dd data-stat="aperte">{numero(civile[OGGI].pendenti)}</dd><span className="stat-note">nei tribunali a giugno 2026, {conSegno(variazione(civile[PRIMO].pendenti, civile[OGGI].pendenti))} dal 2019</span></div>
        <div><dt>Aperte da più di tre anni</dt><dd data-stat="vecchie">{numero(civile[OGGI].arretrato!)}</dd><span className="stat-note">nei tribunali a giugno 2026, {conSegno(variazione(civile[PRIMO].arretrato!, civile[OGGI].arretrato!))} dal 2019</span></div>
      </dl>
      <Indice voci={SEZIONI} />

      <Sezione id="uffici" titolo="Cerca un ufficio">
        <p>Nelle cause civili {migliorati} tribunali su {tribunali} nel 2025 erano più rapidi che nel 2019. Scegli un punto sulla mappa o scrivi il nome della città.</p>
        <Esplora uffici={righe} prima={prima} italia={italia} />
      </Sezione>

      <Sezione id="anni" titolo="Dal 2019 a oggi">
        <p>Nel 2020 i tribunali hanno chiuso meno cause per la pandemia e i giorni sono aumentati. Poi sono scesi, sia in primo grado sia in appello.</p>
        <div className={`${dossier.due} ${styles.semestre}`}>
          {GRADI.map(([tipo, materia, nome]) => {
            const serie = data.totale(tipo, materia);
            return (
              <figure key={nome} data-grado={`${tipo}-${materia}`}>
                <figcaption>{nome}</figcaption>
                <Andamento basso etichetta={`${nome}, giorni`} scrivi={(n) => numero(n)} punti={punti(serie, "giorni")} />
              </figure>
            );
          })}
        </div>
        <p className={dossier.nota}>Giorni. L&apos;ultima colonna, vuota, riguarda solo i primi sei mesi del 2026 e non va letta come un anno intero: a giugno scadevano gli obiettivi del PNRR, e da settembre 2025 una parte delle cause di previdenza conta come chiusa prima della decisione.</p>
        <Tabella titolo="Tutti i numeri" etichetta="Giorni e cause per grado e periodo" colonne={["Grado e periodo", "Giorni", "Aperti a fine periodo", "Chiusi"]}
          righe={[...GRADI, ["cassazione", "civile", "Cassazione, civile"] as const, ["cassazione", "penale", "Cassazione, penale"] as const].flatMap(([tipo, materia, nome]) => data.totale(tipo, materia).map((m, i) => [`${nome}, ${nomePeriodo(PERIODI[i]).toLowerCase()}`, numero(m.giorni!), numero(m.pendenti), numero(m.definiti)]))} />
        <h3>Gli obiettivi del PNRR</h3>
        <p>L&apos;Italia si era impegnata con l&apos;Unione europea a ridurre i giorni e le cause più vecchie entro giugno 2026. A livello nazionale gli obiettivi sono stati raggiunti.</p>
        <ul className={styles.obiettivi}>
          <Obiettivo nome="Giorni, civile" valore={calo(data, "civile")} obiettivo={OBIETTIVI.civile} nota="Somma di tribunali, appello e Cassazione." />
          <Obiettivo nome="Giorni, penale" valore={calo(data, "penale")} obiettivo={OBIETTIVI.penale} nota="Somma di tribunali, appello e Cassazione." />
          <Obiettivo nome="Cause vecchie, tribunali" valore={smaltite(civile[OGGI])!} obiettivo={OBIETTIVI.vecchie} nota="Cause civili iniziate dal 2017 al 2022." />
          <Obiettivo nome="Cause vecchie, corti d'appello" valore={smaltite(appello[OGGI])!} obiettivo={OBIETTIVI.vecchie} nota="Cause civili iniziate dal 2018 al 2022." />
        </ul>
      </Sezione>

      <Sezione id="territori" titolo="Fino al 2025 il Sud ha accelerato e il Nord-est ha rallentato">
        <p>Nel 2019 i tribunali del Sud e delle Isole erano i più lenti nelle cause civili: {numero(area("Sud e Isole")[PRIMO].giorni!)} giorni, contro {numero(area("Nord-ovest")[PRIMO].giorni!)} del Nord-ovest. Nel 2025 sono scesi a {numero(area("Sud e Isole")[ANNO].giorni!)}. Il Nord-est è salito da {numero(area("Nord-est")[PRIMO].giorni!)} a {numero(area("Nord-est")[ANNO].giorni!)}, poi nei primi sei mesi del 2026 è sceso a {numero(area("Nord-est")[OGGI].giorni!)}.</p>
        <Griglia colonne={4}>
          {aree.map((a) => (
            <figure key={a.nome} className={`${styles.area} ${styles.semestre}`} data-area={a.nome}>
              <figcaption>{a.nome}</figcaption>
              <Andamento basso cifre="mai" massimo={scalaAree} etichetta={`${a.nome}, giorni nelle cause civili dei tribunali`} scrivi={(n) => numero(n)} punti={punti(a.serie, "giorni").map((p) => ({ ...p, sotto: undefined }))} />
              <p><span>2019 <b>{numero(a.serie[PRIMO].giorni!)}</b></span><span>2025 <b>{numero(a.serie[ANNO].giorni!)}</b></span><span>giu 26 <b>{numero(a.serie[OGGI].giorni!)}</b></span></p>
            </figure>
          ))}
        </Griglia>
        <Tabella titolo="Tutti i numeri per area" etichetta="Giorni nelle cause civili dei tribunali per area" colonne={["Periodo", ...AREE]} righe={PERIODI.map((p, i) => [nomePeriodo(p), ...aree.map((a) => numero(a.serie[i].giorni!))])} />
        <h3>Dove arrivano più cause di quante se ne chiudono</h3>
        <p>I giorni aumentano anche quando un ufficio lavora come prima ma riceve più cause.{venezia && <> A Venezia nel 2025 sono arrivate {numero(venezia.arrivate[1])} cause, contro {numero(venezia.arrivate[0])} nel 2019. Il tribunale ne ha chiuse {numero(venezia.chiuse[1])}, contro {numero(venezia.chiuse[0])}.</>} In tutta Italia nel 2025 ne sono arrivate {numero(arrivate)} e ne sono state chiuse {numero(chiuse)}.</p>
        <div className="table-scroll" role="region" aria-label="Tribunali con meno cause chiuse che arrivate nel 2025" tabIndex={0}>
          <table className="table" data-sorpassi>
            <thead><tr><th scope="col">Tribunale</th><th scope="col" className="num">Arrivate nel 2019</th><th scope="col" className="num">Arrivate nel 2025</th><th scope="col" className="num">Chiuse nel 2025</th><th scope="col" className="num">Chiuse ogni 100 arrivate</th></tr></thead>
            <tbody>{lontani.map((f) => <tr key={f.u.id}><th scope="row">{f.u.nome}</th><td className="num">{numero(f.arrivate[0])}</td><td className="num">{numero(f.arrivate[1])}</td><td className="num">{numero(f.chiuse[1])}</td><td className="num">{numero((100 * f.chiuse[1]) / f.arrivate[1])}</td></tr>)}</tbody>
          </table>
        </div>
        <p className={dossier.nota}>Liti civili, lavoro e previdenza. Sono escluse volontaria giurisdizione, procedimenti speciali, esecuzioni e fallimenti.</p>
      </Sezione>

      <Sezione id="vecchie" titolo="Le cause aperte da troppo tempo">
        <p>La legge considera ragionevoli tre anni per una causa in tribunale e due in appello. Oltre questi limiti chi aspetta può chiedere un indennizzo allo Stato.</p>
        <div className={dossier.due}>
          <figure data-vecchie="tribunale"><figcaption>Tribunali, cause civili aperte da più di tre anni</figcaption><Andamento basso etichetta="Tribunali, cause civili aperte da più di tre anni" scrivi={(n) => numero(n)} cifra={(n) => `${numero(n / 1000)}`} punti={punti(civile, "arretrato")} /></figure>
          <figure data-vecchie="appello"><figcaption>Corti d&apos;appello, cause civili aperte da più di due anni</figcaption><Andamento basso etichetta="Corti d'appello, cause civili aperte da più di due anni" scrivi={(n) => numero(n)} cifra={(n) => `${numero(n / 1000)}`} punti={punti(appello, "arretrato")} /></figure>
        </div>
        <p className={dossier.nota}>Migliaia di cause.</p>
        <h3>Gli uffici sotto l&apos;obiettivo</h3>
        <p>{inRitardo[0].length} tribunali e {inRitardo[1].length} corti d&apos;appello a giugno 2026 non avevano ancora chiuso il 90% delle cause vecchie. L&apos;obiettivo valeva per l&apos;Italia nel suo insieme, non per il singolo ufficio.</p>
        <ul className={styles.obiettivi} aria-label="Tribunali con la quota più bassa di cause vecchie chiuse">
          {inRitardo[0].slice(0, 8).map((r) => <Obiettivo key={r.u.id} segno="" nome={r.u.nome} valore={r.quota} obiettivo={OBIETTIVI.vecchie} nota={`Ne restano ${numero(r.restano)}.`} />)}
        </ul>
        <p className={dossier.nota}>Quota di cause vecchie chiuse. La linea scura segna il 90%.</p>
        <Tabella titolo="Tutti gli uffici sotto il 90%" etichetta="Uffici sotto il 90% di cause vecchie chiuse" colonne={["Ufficio", "Quota chiusa", "Ancora aperte"]} righe={inRitardo.flat().map((r) => [`${r.u.tipo === "tribunale" ? "Tribunale" : "Corte d'appello"}, ${r.u.nome}`, `${uno(r.quota)}%`, numero(r.restano)])} />
      </Sezione>

      <Sezione id="durata" titolo="Quanto sono durate davvero le cause">
        <p>I giorni visti finora sono una stima per il futuro. Il Ministero misura anche quanto è durata in media ogni causa chiusa. Nei tribunali le cause civili ordinarie chiuse nel {dUltimo} sono durate {numero(dTribunali.giorni.at(-1)!)} giorni, più dei {numero(dTribunali.giorni[d19])} del 2019. La durata è cresciuta in {cresciute} tribunali su {tribunali}.</p>
        <p>Le due misure non si contraddicono. Quando un ufficio chiude le cause rimaste indietro, le cause aperte diminuiscono, ma la durata media di quelle chiuse sale. Per lo stesso motivo la media di un singolo ufficio può cambiare molto da un anno all&apos;altro.</p>
        <div className={dossier.due}>
          {([["Tribunali", dTribunali], ["Corti d'appello", dAppello]] as const).map(([nome, d]) => (
            <figure key={nome} data-durata={d.tipo}>
              <figcaption>{nome}, durata media in giorni</figcaption>
              <Andamento basso cifre="largo" etichetta={`${nome}, durata media delle cause civili ordinarie chiuse`} scrivi={(n) => `${numero(n)} giorni`} cifra={(n) => numero(n)} punti={data.anniDurata.map((anno, i) => ({ id: String(anno), nome: String(anno), sotto: `’${String(anno).slice(2)}`, valore: d.giorni[i] }))} />
            </figure>
          ))}
        </div>
        <Tabella titolo="Durata per materia" etichetta="Durata media delle cause civili chiuse, per materia" colonne={["Ufficio e materia", "2014", "2019", String(dUltimo)]}
          righe={data.durate.filter((d) => d.livello === "Italia").map((d) => [`${d.tipo === "tribunale" ? "Tribunali" : "Corti d'appello"}, ${d.materia.toLowerCase()}`, numero(d.giorni[0]), numero(d.giorni[d19]), numero(d.giorni.at(-1)!)])} />
      </Sezione>

      <Sezione id="metodo" titolo="Metodo e fonti">
        <ul className={styles.metodo}>
          <li><strong>Come si calcolano i giorni.</strong> Cause aperte a fine periodo, divise per quelle chiuse nel periodo e moltiplicate per i giorni del periodo. È la misura usata in Europa, chiamata disposition time. Abbiamo ricalcolato ogni valore: coincidono con quelli pubblicati dal Ministero.</li>
          <li><strong>Che cosa non dicono.</strong> Non è la durata di un processo e non misura il lavoro dei giudici. Mancano il numero di magistrati e di cancellieri e la difficoltà delle cause, che cambia da un ufficio all&apos;altro.</li>
          <li><strong>Il civile</strong> comprende liti, lavoro e previdenza. Sono escluse le esecuzioni. Le cause vecchie seguono un conteggio diverso e più largo, quindi non vanno divise per le cause aperte.</li>
          <li><strong>Il penale</strong> comprende gip, gup, dibattimento e assise. Le indagini delle procure sono escluse.</li>
          <li><strong>Previdenza.</strong> Per gli accertamenti medici sulle invalidità, i chiusi del 2025 sono in parte stimati dal Ministero. Nel 2026 contano come chiusi anche quelli sospesi in attesa del consulente.</li>
          <li><strong>Sud e Isole</strong> sono insieme perché la fonte li pubblica così.</li>
        </ul>
        <Fonti fonti={data.fonti} aggiornato={data.observedAt} />
        <p className={dossier.nota}>Le <a href={data.condizioni} target="_blank" rel="noreferrer">note legali</a> del Ministero permettono di riprodurre i dati per fini non commerciali, citando la fonte.</p>
        <h3>Per continuare</h3>
        <Collegamenti voci={[
          { href: "/studi/costo-magistratura", nome: "Costo della magistratura", testo: "Quanto spende lo Stato per giudici e procure" },
          { href: "/ministeri", nome: "Ministeri", testo: "La spesa del Ministero della Giustizia e degli altri" },
        ]} />
      </Sezione>
    </main>
  );
}

export default async function TribunaliPage() {
  let data: Tribunali;
  try {
    data = await loadTribunali();
  } catch (error) {
    if (!(error instanceof DocumentUnavailableError)) throw error;
    return (
      <main className="shell page">
        <header className="page-intro"><h1>{TITOLO}</h1><p role="status">I dati non sono disponibili in questo momento. Riprova tra qualche minuto.</p></header>
      </main>
    );
  }
  return <Studio data={data} />;
}
