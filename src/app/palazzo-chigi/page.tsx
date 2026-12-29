import type { CSSProperties } from "react";

import { longDate } from "@/lib/format";
import { publicPageMetadata } from "@/lib/page-metadata";
import { impegnatoAnno, pagato, pagatoAnno, type Capitolo } from "@/lib/palazzo-chigi";
import { loadCapitoli, loadPalazzoChigi } from "@/lib/palazzo-chigi-store";

import { CercaVoci } from "./cerca-voci";
import { Colonne } from "@/components/dossier/colonne";
import { Esplora, type Vista } from "./esplora";
import { importo, miliardi, numero, pct, uno } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import dossier from "@/components/dossier/dossier.module.css";
import styles from "./palazzo-chigi.module.css";

// Static page: the data are read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

export const metadata = publicPageMetadata({
  path: "/palazzo-chigi",
  image: "/og/palazzo-chigi.jpg",
  title: "I conti di Palazzo Chigi dal 2014 al 2028",
  description:
    "Quanto riceve e quanto spende la Presidenza del Consiglio, voce per voce: rendiconti 2014-2025, previsione 2026-2028, personale, affitti e incarichi.",
});

const SEZIONI = [
  ["flusso", "Entrate e uscite"], ["anni", "Anno per anno"], ["voci", "Cerca una voce"], ["fermi", "Fondi non spesi"],
  ["palazzo", "Personale e sedi"], ["incarichi", "Incarichi"], ["previsione", "2026-2028"], ["metodo", "Fonti"],
] as const;

/** Reserve funds: money is moved from here to other items, so nothing can be paid on them. */
const FONDI_TECNICI = [234, 235];
/** Short names for the items shown in the lists, checked against the source name. */
const NOMI: Readonly<Record<number, readonly [string, RegExp]>> = {
  979: ["Emergenze nazionali", /emergenze nazionali/u],
  766: ["Terremoto del Centro Italia", /eventi sismici.*centro Italia/u],
  857: ["Inclusione delle persone con disabilità", /inclusione delle persone con disabilità/u],
  224: ["Otto per mille dello Stato", /otto per mille/u],
  962: ["Opere contro frane e alluvioni", /rischio idraulico e idrogeologico/u],
  994: ["Comuni marginali", /comuni marginali/u],
  921: ["Investimenti in aree e beni dismessi", /aree dismesse/u],
  908: ["Rischio sismico delle infrastrutture", /rischio sismico delle infrastrutture/u],
  703: ["Prevenzione del rischio sismico", /prevenzione del rischio sismico/u],
  963: ["Emergenza Covid", /rischio sanitario/u],
  993: ["Edifici pubblici a rischio sismico", /vulnerabilità sismica degli edifici pubblici/u],
  489: ["Interventi per l'editoria da stabilire", /editoria da stabilire/u],
  377: ["Assunzioni nella Regione Calabria", /assunzioni nella regione Calabria/u],
  985: ["Adeguamento degli operatori mobili a IT\u2011alert", /allarme pubblico/u],
  928: ["Svantaggi dell'insularità", /insularità/u],
  709: ["Alluvione del novembre 2020 in Sardegna", /28 novembre 2020/u],
  964: ["Polo logistico della Protezione civile", /polo logistico/u],
};
function nomeBreve(c: Capitolo): string {
  const breve = NOMI[c.c];
  if (!breve) return c.n;
  if (!breve[1].test(c.n)) throw new Error(`Palazzo Chigi: il capitolo ${c.c} ha cambiato oggetto`);
  return breve[0];
}

type Nodo = Readonly<{ id: string; nome: string; nota: string; valore: number }>;

/** Flow figure: ribbons in a stretched drawing, names and amounts as page text beside it. */
function Flusso({ da, a, totale }: Readonly<{ da: readonly Nodo[]; a: readonly Nodo[]; totale: number }>) {
  const VUOTO = 5;
  const disponi = (nodi: readonly Nodo[]) => {
    const altezza = 100 - VUOTO * (nodi.length - 1);
    let y = 0;
    let centro = 0;
    return nodi.map((n) => {
      const h = (altezza * n.valore) / totale;
      const hc = (100 * n.valore) / totale;
      const posto = { ...n, y, h, c: centro, hc };
      y += h + VUOTO;
      centro += hc;
      return posto;
    });
  };
  const [sinistra, destra] = [disponi(da), disponi(a)];
  const nastro = (x1: number, y1: number, h1: number, x2: number, y2: number, h2: number) => {
    const m = (x1 + x2) / 2;
    return `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}V${y2 + h2}C${m} ${y2 + h2} ${m} ${y1 + h1} ${x1} ${y1 + h1}Z`;
  };
  const etichette = (nodi: typeof sinistra, lato: string) => (
    <ul data-lato={lato}>
      {nodi.map((n) => <li key={n.id} data-nodo={n.id} style={{ "--y": `${n.y + n.h / 2}%` } as CSSProperties}><strong>{importo(n.valore)}</strong><span>{n.nome}</span><small>{n.nota}</small></li>)}
    </ul>
  );
  return (
    <figure className={styles.flusso} data-flusso>
      {etichette(sinistra, "da")}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {sinistra.map((n) => <g key={n.id} data-nodo={n.id}><path d={nastro(1.6, n.y, n.h, 49, n.c, n.hc)} /><rect x="0" y={n.y} width="1.6" height={n.h} /></g>)}
        {destra.map((n) => <g key={n.id} data-nodo={n.id}><path d={nastro(51, n.c, n.hc, 98.4, n.y, n.h)} /><rect x="98.4" y={n.y} width="1.6" height={n.h} /></g>)}
        <rect data-centro="" x="49" y="0" width="2" height="100" />
      </svg>
      {etichette(destra, "a")}
    </figure>
  );
}

export default function PalazzoChigiPage() {
  const d = loadPalazzoChigi();
  const { capitoli } = loadCapitoli();
  const u = d.anni.length - 1;
  const anno = d.anni[u];
  const [t, e, a] = [d.totali[u], d.entrate[u], d.avanzo];
  const totaleAvanzo = a.competenza + a.residui;
  const lavoro = d.personale.at(-1)!;
  const annoSedi = Math.max(...d.affitti.map((r) => r.anno));
  const sedi = d.affitti.filter((r) => r.anno === annoSedi).sort((x, y) => (y.importo ?? 0) - (x.importo ?? 0));
  const canoni = sedi.reduce((s, r) => s + (r.importo ?? 0), 0);
  const viste: Vista[] = [
    { id: "strutture", nome: "Struttura", gruppi: d.strutture.map(({ id, nome, pagato: p }) => ({ id, nome, pagato: p })) },
    { id: "missioni", nome: "Obiettivo", gruppi: d.missioni.map(({ id, nome, pagato: p }) => ({ id: String(id), nome, pagato: p })) },
    { id: "categorie", nome: "Tipo di spesa", gruppi: d.categorie.map(({ id, nome, pagato: p }) => ({ id, nome, pagato: p })) },
  ];
  const nel = (c: Capitolo) => c.v[anno];
  const correnti = capitoli.filter(nel);
  const esempi = [...correnti].sort((x, y) => pagato(nel(y)) - pagato(nel(x))).slice(0, 6)
    .map((c) => ({ s: c.s, c: c.c, n: c.n, pagato: d.anni.map((y) => (c.v[y] ? pagato(c.v[y]) : null)) }));
  // Everyday words for items whose official name differs, such as "fitto di locali" for rents.
  const parole = [...d.voci.flatMap((v) => v.capitoli.map((c) => [`segretariato/${c}`, v.nome] as const)), ...correnti.filter((c) => NOMI[c.c]).map((c) => [`${c.s}/${c.c}`, nomeBreve(c)] as const)];
  const fermi = correnti.filter((c) => !FONDI_TECNICI.includes(c.c)).sort((x, y) => nel(y)[4] - nel(x)[4]).slice(0, 8);
  const tecnici = correnti.filter((c) => FONDI_TECNICI.includes(c.c));
  if (tecnici.length !== 2) throw new Error("Palazzo Chigi: fondi di riserva assenti");
  // At least two years with a million or more, and no commitment or payment in any of them.
  const maiSpesi = correnti.filter((c) => !FONDI_TECNICI.includes(c.c) && nel(c)[1] >= 5e8).map((c) => {
    const anni = d.anni.filter((y) => c.v[y] && c.v[y][1] >= 1e8);
    return { c, anni, usato: anni.reduce((s, y) => s + c.v[y][2] + c.v[y][3] + c.v[y][6], 0) };
  }).filter((x) => x.anni.length >= 2 && x.usato === 0).sort((x, y) => nel(y.c)[1] - nel(x.c)[1]);
  const protezione = d.strutture.find((s) => s.id === "protezione-civile")!;
  const spazio = d.strutture.find((s) => s.id === "spazio")!;
  const i19 = d.anni.indexOf(2019);
  const nota = `Tra il 2019 e il 2021 i fondi della Protezione civile passano da ${uno(protezione.stanziato[i19]! / 1e11)} a ${uno(protezione.stanziato[i19 + 2]! / 1e11)} miliardi. Dal ${d.anni[spazio.stanziato.findIndex((v) => v !== null)]} si aggiungono i programmi spaziali.`;
  const liti = d.voci.find((v) => v.id === "liti")!;
  const quotidiane = d.voci.filter((v) => v.id !== "liti");
  const incarichi = d.incarichi.strutture.filter((s) => s.nome !== "Altre strutture").slice(0, 10);
  const previsione = d.previsione.strutture.slice(0, 10);

  return (
    <main className={`shell page ${dossier.pagina} ${styles.pagina}`}>
      <div className="page-intro">
        <h1>I conti di Palazzo Chigi</h1>
        <p>
          Quanto riceve la Presidenza del Consiglio, quanto spende e per cosa. {numero(d.righe.capitoli)} voci di spesa dal {d.anni[0]} al {anno},
          la previsione fino al {d.previsione.anni.at(-1)}, il personale, gli affitti e gli incarichi.
        </p>
      </div>

      <dl className="stat-strip">
        <div><dt>Pagati nel {anno}</dt><dd>{miliardi(pagatoAnno(t))}</dd><span className="stat-note">{uno(t.pagatoResidui / 1e11)} miliardi per impegni degli anni prima</span></div>
        <div><dt>Disponibili nel {anno}</dt><dd>{miliardi(t.definitivo)}</dd><span className="stat-note">{pct(e.avanzo, t.definitivo)} arriva dagli anni prima</span></div>
        <div><dt>Dipendenti in servizio</dt><dd>{numero(lavoro.presenti)}</dd><span className="stat-note">a tempo indeterminato, 31 dicembre {lavoro.anno}</span></div>
        <div><dt>Canoni di affitto {annoSedi}</dt><dd>{uno(canoni / 1e8)} milioni</dd><span className="stat-note">all&apos;anno, {sedi.length} contratti e indennità</span></div>
      </dl>

      <Indice voci={SEZIONI} />

      <Sezione id="flusso" titolo="Da dove arrivano i soldi e dove finiscono">
        <p>
          Nel {anno} la Presidenza ha avuto a disposizione {miliardi(t.definitivo)}. Lo Stato ne ha trasferiti {uno(e.stato / 1e11)};
          la parte più grande, {uno(e.avanzo / 1e11)}, era rimasta dagli anni precedenti. A fine anno {miliardi(t.economie)} non erano impegnati.
        </p>
        <Flusso totale={t.definitivo}
          da={[
            { id: "avanzo", nome: "Rimasti dagli anni prima", nota: "avanzo degli esercizi precedenti", valore: e.avanzo },
            { id: "stato", nome: "Trasferiti dallo Stato", nota: "nel corso dell'anno", valore: e.stato },
            { id: "restituzioni", nome: "Rimborsi e recuperi", nota: "somme restituite", valore: e.restituzioni },
          ]}
          a={[
            { id: "fermo", nome: "Non impegnati", nota: "nessun obbligo di spesa preso", valore: t.economie },
            { id: "pagato", nome: "Pagati", nota: "usciti nell'anno", valore: t.pagatoCompetenza },
            { id: "rimasto", nome: "Impegnati, da pagare", nota: "si pagano dal 2026", valore: t.rimastoCompetenza },
          ]} />
        <h3>I soldi rimasti a fine {anno}: {miliardi(totaleAvanzo)}</h3>
        <p>
          Sono gli {uno(a.competenza / 1e11)} miliardi non impegnati più {importo(a.residui)} di vecchi impegni cancellati. La relazione ufficiale ne considera disponibili
          solo {importo(a.libero)}: il resto passa al {anno + 1} o copre vecchi debiti.
        </p>
        <div className={styles.barra} data-avanzo role="img" aria-label={`${importo(a.riporti)} riportati all'anno dopo, ${importo(a.perenti)} per vecchi debiti, ${importo(a.libero)} liberi`}>
          {([["riporti", a.riporti], ["perenti", a.perenti], ["libero", a.libero]] as const).map(([k, v]) => <b key={k} data-parte={k} style={{ flexGrow: v }} />)}
        </div>
        <dl className={styles.parti}>
          <div data-parte="riporti"><dt>Riportati al {anno + 1}</dt><dd>{importo(a.riporti)}</dd><p>In base all&apos;articolo 9 del regolamento contabile (DPCM 10 aprile 2024).</p></div>
          <div data-parte="perenti"><dt>Per vecchi debiti</dt><dd>{importo(a.perenti)}</dd><p>Somme che i creditori possono ancora chiedere (residui perenti).</p></div>
          <div data-parte="libero"><dt>Liberi</dt><dd>{importo(a.libero)}</dd><p>Passano al fondo di riserva del {anno + 1}.</p></div>
        </dl>
      </Sezione>

      <Sezione id="anni" titolo="Dodici anni di conti">
        <Esplora totali={d.totali} viste={viste} nota={nota} />
      </Sezione>

      <Sezione id="voci" titolo="Cerca una voce di spesa">
        <p>Ogni voce è un capitolo del bilancio. Aprila per vedere gli importi di ogni anno.</p>
        <CercaVoci anni={d.anni} strutture={d.strutture.map((s) => [s.id, s.nome] as const)} esempi={esempi} parole={parole} totale={d.righe.capitoli} />
      </Sezione>

      <Sezione id="fermi" titolo="I fondi non spesi">
        <p>Le otto voci con più soldi non impegnati nel {anno}. Alcune finanziano opere e ricostruzioni che durano anni.</p>
        <ul className={dossier.legenda} aria-label="Legenda">
          <li><i data-parte="pagato" aria-hidden="true" />Pagati</li><li><i data-parte="rimasto" aria-hidden="true" />Impegnati, da pagare</li><li><i data-parte="fermo" aria-hidden="true" />Non impegnati</li>
        </ul>
        <ol className={styles.fermi} data-fermi>
          {fermi.map((c) => {
            const v = nel(c);
            return (
              <li key={`${c.s}/${c.c}`}>
                <span>{nomeBreve(c)}<small>capitolo {c.c}</small></span>
                <strong>{importo(v[4])}<small>su {importo(v[1])}</small></strong>
                <i aria-hidden="true" style={{ width: `${(100 * v[1]) / Math.max(...fermi.map((f) => nel(f)[1]))}%` }}>{([["pagato", v[2]], ["rimasto", v[3]], ["fermo", v[4]]] as const).filter(([, x]) => x > 0).map(([k, x]) => <b key={k} data-parte={k} style={{ flexGrow: x }} />)}</i>
              </li>
            );
          })}
        </ol>
        <p className={dossier.nota}>
          Sono esclusi il fondo di riserva ({importo(nel(tecnici.find((c) => c.c === 234)!)[1])}) e il fondo per i residui perenti ({importo(nel(tecnici.find((c) => c.c === 235)!)[1])}):
          su questi due capitoli non si spende, le somme vengono spostate su altre voci.
        </p>
        <h3>Finanziati per anni, senza alcuna spesa</h3>
        <p>Voci con almeno 5 milioni nel {anno} che, in tutti gli anni in cui hanno avuto almeno un milione, non hanno registrato impegni né pagamenti.</p>
        <ul className={styles.mai} data-mai>
          {maiSpesi.map(({ c, anni }) => <li key={`${c.s}/${c.c}`}><strong>{importo(nel(c)[1])}</strong><span>{nomeBreve(c)}</span><small>{anni.length} anni, dal {anni[0]} · capitolo {c.c}</small></li>)}
        </ul>
      </Sezione>

      <Sezione id="palazzo" titolo="Personale, sedi e spese di funzionamento">
        <div className={dossier.due}>
          <figure>
            <figcaption>Dipendenti a tempo indeterminato in servizio</figcaption>
            <p className={dossier.cifra}>{numero(lavoro.presenti)}</p>
            <Colonne anni={d.personale.map((p) => p.anno)} valori={d.personale.map((p) => p.presenti)} nome="Dipendenti in servizio" formato={numero} />
            <p className={dossier.nota}>{numero(lavoro.ruolo)} sono dipendenti della Presidenza. Gli altri sono in comando o distacco da altre amministrazioni. Al 31 dicembre.</p>
          </figure>
          <figure>
            <figcaption>Costo annuo del lavoro</figcaption>
            <p className={dossier.cifra}>{uno(lavoro.costo / 1e8)} milioni</p>
            <Colonne anni={d.personale.map((p) => p.anno)} valori={d.personale.map((p) => p.costo)} nome="Costo annuo del lavoro" />
            <p className={dossier.nota}>Nel {d.personale[0].anno} era {uno(d.personale[0].costo / 1e8)} milioni. Dato del conto annuale, compresi arretrati e contributi.</p>
          </figure>
        </div>
        <h3>Che cosa costa far funzionare gli uffici</h3>
        <p>Pagamenti del Segretariato generale. L&apos;altezza delle colonne si confronta solo dentro lo stesso riquadro.</p>
        <ul className={dossier.piccoli} data-voci-palazzo>
          {quotidiane.map((v) => (
            <li key={v.id} data-spesa={v.id}><h4>{v.nome}</h4><p><strong>{importo(v.pagato[u])}</strong><small>{importo(v.pagato[0])} nel {d.anni[0]}</small></p><Colonne anni={d.anni} valori={v.pagato} nome={v.nome} /></li>
          ))}
        </ul>
        <h3>Liti e risarcimenti pagati per conto dello Stato</h3>
        <div className={dossier.accanto}>
          <div>
            <p className={dossier.cifra}>{importo(liti.pagato.reduce((x, y) => x + y, 0))}</p>
            <p>pagati dal {d.anni[0]} al {anno}. Sono condanne che la Presidenza riceve perché rappresenta lo Stato, per esempio per direttive europee non attuate. Il {d.anni[liti.pagato.indexOf(Math.max(...liti.pagato))]} è l&apos;anno più alto, con {importo(Math.max(...liti.pagato))}.</p>
          </div>
          <Colonne anni={d.anni} valori={liti.pagato} nome={liti.nome} />
        </div>
        <h3>Le sedi in affitto nel {annoSedi}</h3>
        <ol className={dossier.barre} data-sedi>
          {sedi.map((s, n) => (
            <li key={`${s.indirizzo}-${n}`}>
              <span>{s.indirizzo}</span><strong>{importo(s.importo!)}</strong>
              <i aria-hidden="true"><b style={{ width: `${(100 * s.importo!) / sedi[0].importo!}%` }} /></i>
              <small>{s.tipo}{s.mq ? `, ${numero(s.mq)} metri quadrati, ${numero(s.importo! / 100 / s.mq)} € al metro` : ""}</small>
            </li>
          ))}
        </ol>
        <p className={dossier.nota}>Canone annuo dichiarato, senza oneri accessori. L&apos;indennità di occupazione si paga quando il contratto è scaduto e l&apos;immobile è ancora in uso.</p>
      </Sezione>

      <Sezione id="incarichi" titolo="Consulenze e collaborazioni">
        <p>
          {numero(d.incarichi.totale)} incarichi nell&apos;elenco in vigore scaricato il {longDate(d.aggiornato)}; {numero(d.incarichi.gratuiti)} sono gratuiti.
          Le dieci strutture con più incarichi:
        </p>
        <ol className={dossier.barre} data-incarichi>
          {incarichi.map((s) => <li key={s.nome}><span>{s.nome}</span><strong>{numero(s.incarichi)}</strong><i aria-hidden="true"><b style={{ width: `${(100 * s.incarichi) / incarichi[0].incarichi}%` }} /></i></li>)}
        </ol>
        <p className={dossier.nota}>Non pubblichiamo un totale dei compensi: nella fonte alcuni sono annui, altri coprono tutto l&apos;incarico.</p>
      </Sezione>

      <Sezione id="previsione" titolo="Che cosa prevede il bilancio 2026-2028">
        <p>
          Il {anno + 1} parte da {miliardi(d.previsione.totale[0])}, contro i {miliardi(t.iniziale)} di inizio {anno}. Durante l&apos;anno si aggiungono altri trasferimenti e l&apos;avanzo:
          nel {anno} la disponibilità è salita così a {miliardi(t.definitivo)}.
        </p>
        <div className="table-scroll" role="region" aria-label="Stanziamenti previsti per struttura" tabIndex={0}>
          <table className={`table ${styles.previsione}`}>
            <thead><tr><th scope="col">Milioni di euro</th>{d.previsione.anni.map((y) => <th key={y} scope="col">{y}</th>)}</tr></thead>
            <tbody>{previsione.map((s) => <tr key={s.id}><th scope="row">{s.nome}</th>{s.stanziato.map((v, i) => <td key={i}>{uno(v / 1e8)}</td>)}</tr>)}</tbody>
            <tfoot><tr><th scope="row">Totale, con le altre strutture</th>{d.previsione.totale.map((v, i) => <td key={i}>{uno(v / 1e8)}</td>)}</tr></tfoot>
          </table>
        </div>
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i numeri">
        <dl className={dossier.glossario}>
          <div><dt>Disponibile</dt><dd>Lo stanziamento definitivo: quanto si poteva spendere nell&apos;anno.</dd></div>
          <div><dt>Impegnato</dt><dd>La somma che la Presidenza si è obbligata a pagare. Nel {anno}: {miliardi(impegnatoAnno(t))}.</dd></div>
          <div><dt>Pagato</dt><dd>I soldi usciti dalla cassa, per impegni dell&apos;anno o di quelli precedenti.</dd></div>
          <div><dt>Avanzo</dt><dd>Quello che resta a fine anno e passa all&apos;anno dopo. Per questo i totali di anni diversi non si sommano.</dd></div>
        </dl>
        <p>
          I conti riguardano la sola Presidenza del Consiglio, senza ministeri e Parlamento. Per ogni voce lo stanziamento coincide con la somma di pagato, da pagare e non impegnato,
          e in ogni anno le entrate coincidono con gli stanziamenti. Le strutture sono seguite per nome, perché i codici sono stati riusati; le voci cambiano oggetto o si uniscono nel tempo.
          Nel {d.pagamenti.anno} le fatture sono state pagate in media {uno(Math.abs(d.pagamenti.giorni))} giorni prima della scadenza; {importo(d.pagamenti.oltreScadenza)} sono stati pagati in ritardo.
        </p>
        <Fonti fonti={d.fonti} aggiornato={d.aggiornato} nota="Le pagine della fonte non indicano una licenza." />
      </Sezione>
    </main>
  );
}
