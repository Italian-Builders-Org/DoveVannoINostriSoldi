import { edizione, percorso, percorsoContratto } from "@/lib/dvns-appalti/anni";
import type { Contratto, Quadro } from "@/lib/dvns-appalti/modello";
import { ENTI_MIN_CONTRATTI } from "@/lib/dvns-appalti/query";
import { sintesi } from "@/lib/dvns-appalti/selettori";
import { dataLunga, euroBreve, euroEsatto, euroTondo, intero, pct } from "@/lib/dvns-appalti/testo";
import { ANOMALIE, FONTI, GLOSSARIO, PROCEDURE } from "@/lib/dvns-appalti/voci";

import s from "./appalti.module.css";
import { Blocco, Cifre, Fonte, Pagina, Testata, Vai } from "./parti";

const INDICE = [["leggere", "Prima di leggere"], ["copertura", "Che cosa c'è"], ["regole", "Come contiamo"], ["analisi", "Le analisi"], ["parole", "Le parole"], ["fonti", "Fonti e licenze"]] as const;
const ARCHIVI: [string, string][] = [
  ["contracts.", "Contratti"], ["contract_winners.", "Vincitori"], ["suppliers.", "Imprese"], ["authorities.", "Enti"], ["cpv_catalog.", "Categorie CPV"],
  ["agg_breakdowns.", "Riepiloghi"], ["agg_repeated_direct_awards.", "Affidamenti ripetuti"], ["agg_anomalies_summary.", "Importi anomali"], ["agg_single_bid", "Offerta unica"],
];

export function Metodo({ q, grandi }: { q: Quadro; grandi: Contratto[] }) {
  const { anno, kpi: k, provenance: p } = q, t = sintesi(q), e = edizione(anno)!;
  const date: [string, string | null][] = [
    ["Codici di gara pubblicati fino al", p.cigAl], ["Aggiudicazioni registrate fino al", p.aggiudicazioniAl], ["Vincitori registrati fino al", p.vincitoriAl],
    ["Indicatori sull'offerta unica al", p.offertaUnicaAl], ["Anagrafica degli enti al", p.entiAl], ["Elaborazione del", p.elaboratoIl],
  ];
  return (
    <Pagina>
      <Testata anno={anno} vista="metodo" titolo="Metodo e fonti">Da dove vengono i numeri di DVNS Appalti, come li contiamo e che cosa non possono dire.</Testata>
      <nav className={`page-index ${s.indice}`} aria-label="In questa pagina"><p>In questa pagina</p><ul>{INDICE.map(([id, n]) => <li key={id}><a href={`#${id}`}>{n}</a></li>)}</ul></nav>

      <Blocco id="leggere" titolo="Prima di leggere questi numeri">
        <div className={s.prosa}>
          <ul>
            <li><strong>Sono importi aggiudicati, non pagamenti.</strong> È il valore che l&apos;ente dichiara quando sceglie il vincitore. Quanto è stato pagato davvero può essere diverso e arrivare in più anni.</li>
            <li><strong>L&apos;anno è quello in cui il contratto è stato avviato</strong>, cioè quando ANAC ha pubblicato il suo codice di gara (CIG).</li>
            <li><strong>I dati si fermano a una data.</strong> Le aggiudicazioni arrivano al {dataLunga(p.aggiudicazioniAl)} e i vincitori al {dataLunga(p.vincitoriAl)}. {intero(k.senzaAggiudicazione)} contratti risultano ancora senza aggiudicazione: alcuni possono essere stati aggiudicati più tardi.</li>
            <li><strong>Un numero insolito non è un&apos;accusa.</strong> Le analisi segnalano casi da guardare meglio. Per giudicarli servono gli atti dell&apos;ente.</li>
          </ul>
        </div>
      </Blocco>

      <Blocco id="copertura" titolo="Quali contratti ci sono">
        <Cifre label="Copertura dei dati" voci={[
          ["Contratti presenti", intero(k.contratti)],
          ...(q.copertura ? [["Pubblicati da ANAC", intero(q.copertura.pubblicati)], ["Copertura", pct(q.copertura.quota, 2), `${intero(q.copertura.mancanti)} mancanti`]] as [string, string, string?][] : []),
          ["Aggiudicati", intero(k.aggiudicati)],
        ]} />
        <div className={s.prosa}>
          <p>Uniamo due raccolte costruite sugli stessi dati ANAC: i contratti degli enti presenti in IndicePA e la storia delle imprese che li hanno vinti. Così entrano anche {intero(k.contrattiFuoriIpa)} contratti di committenti fuori da IndicePA, soprattutto società pubbliche.{q.copertura ? " I contratti mancanti sono in genere quelli di questi committenti senza un'aggiudicazione pubblicata." : ""}</p>
          {t.senzaDettagli ? <p>Per {intero(t.senzaDettagli)} contratti non abbiamo trovato un vincitore collegato: mancano la descrizione e la procedura. Restano nei conteggi e, quando c&apos;è, si riconoscono dalla categoria.</p> : null}
          <p>La Regione è quella in cui ha sede l&apos;ente, non il luogo in cui si svolge il lavoro. Ministeri e centrali acquisti nazionali pesano quindi sul Lazio.</p>
        </div>
        <dl className={s.tecnici}>{date.map(([n, d]) => (d ? <div key={n}><dt>{n}</dt><dd>{dataLunga(d)}</dd></div> : null))}</dl>
      </Blocco>

      <Blocco id="regole" titolo="Come contiamo i soldi">
        <div className={s.prosa}>
          <h3>Importi anomali</h3>
          <p>La somma di tutti gli importi dichiarati è {euroEsatto(k.dichiarato)}. Ne togliamo {intero(k.anomali)} che non superano i controlli automatici e arriviamo a {euroEsatto(k.valore)}. Nessun contratto viene cancellato: ognuno resta consultabile con il motivo della segnalazione.</p>
          <ul>{Object.values(ANOMALIE).map((a) => <li key={a.nome}><strong>{a.nome}</strong> ({a.esclusa ? "escluso" : "tenuto con un avviso"}). {a.spiega}</li>)}</ul>
          <p>Il controllo sulle dieci volte la base di gara vale da 100.000 euro in su. Le soglie ordinarie dell&apos;affidamento diretto nel {anno} sono {euroTondo(e.soglie.serviziForniture)} per servizi e forniture e {euroTondo(e.soglie.lavori)} per i lavori. <Vai href={percorso(anno, "importi-anomali")}>Vedi gli importi anomali</Vai></p>
          {e.casiDaVerificare.map((cig) => {
            const c = grandi.find((g) => g.cig === cig);
            return <p key={cig}>Il contratto <Vai href={percorsoContratto(cig, anno)}>{cig}</Vai>{c?.importo ? `, da ${euroBreve(c.importo)},` : ""} supera i controlli automatici ma ha un importo da verificare. Lo segnaliamo con un avviso e lo escludiamo dalle classifiche.</p>;
          })}
          <p>Dalle classifiche di imprese ed enti restano fuori anche gli altri affidamenti in house e le concessioni da un miliardo in su, che di solito coprono molti anni.</p>
          <h3>Accordi quadro</h3>
          <p>Un accordo quadro fissa un tetto di spesa; i soldi si impegnano con gli ordini successivi. Sommare entrambi conterebbe due volte gli stessi acquisti. Teniamo separati i {intero(k.accordiQuadro)} accordi quadro ({euroBreve(k.valoreQuadri)}) dai {intero(k.adesioni)} ordini che ne derivano ({euroBreve(k.valoreAdesioni)}). Senza i tetti il totale è {euroBreve(k.valoreSenzaQuadri)}.</p>
          <h3>Più vincitori</h3>
          <p>{intero(k.condivisi)} contratti sono stati vinti da più imprese insieme, per esempio in raggruppamento temporaneo. Nei totali l&apos;importo conta una volta sola. Non lo attribuiamo alle singole imprese, perché i dati non dicono come è diviso.</p>
          <h3>Categorie e procedure</h3>
          <p>La categoria viene dalle prime due cifre del codice CPV scelto dall&apos;ente. Le procedure ANAC sono raggruppate in poche voci; gli ordini da accordi quadro stanno a parte anche quando la fonte li chiama affidamenti diretti. Il PNRR è indicato solo se la descrizione lo cita ({intero(k.pnrr)} contratti).</p>
        </div>
      </Blocco>

      <Blocco id="analisi" titolo="Come sono fatte le analisi">
        <div className={s.prosa}>
          <h3><Vai href={percorso(anno, "affidamenti-ripetuti")}>Affidamenti diretti ripetuti</Vai></h3>
          <p>Almeno tre affidamenti diretti dallo stesso ente alla stessa impresa nella stessa categoria, per almeno 100.000 euro in tutto.{q.coppieRipetute ? ` I casi sono ${intero(q.coppieRipetute)}${q.coppieDisponibili && q.coppieDisponibili < q.coppieRipetute ? ` e si possono consultare i ${intero(q.coppieDisponibili)} di valore più alto` : ""}.` : ""} Contiamo anche i contratti tra 35.000 e 40.000 euro e quelli appena sotto la soglia. Sono segnali statistici da verificare.</p>
          <h3><Vai href={percorso(anno, "concentrazione")}>Concentrazione</Vai></h3>
          <p>Per ogni ente misuriamo la quota di valore che va ai primi tre fornitori e l&apos;indice di Herfindahl-Hirschman. Il quadro nazionale considera gli enti con almeno {ENTI_MIN_CONTRATTI} contratti aggiudicati. Nella scheda di un ente il confronto è con enti dello stesso tipo e con un numero simile di contratti.</p>
          <h3><Vai href={percorso(anno, "offerta-unica")}>Offerta unica</Vai></h3>
          <p>Gli indicatori vengono dallo <Vai href="/appalti/concorrenza">studio sulla concorrenza</Vai>: procedure ANAC aggiudicate da 40.000 euro in su, esclusi gli affidamenti diretti, e lotti pubblicati sulla Gazzetta europea. Hanno un perimetro e una data di aggiornamento diversi dal resto.</p>
          <h3>Ricerca</h3>
          <p>I risultati sono ordinati per importo. Quando una ricerca è molto ampia mostriamo una selezione e lo scriviamo sopra l&apos;elenco.</p>
          <h3>Dati personali</h3>
          <p>Non pubblichiamo codici fiscali delle imprese. Nelle analisi non nominiamo professionisti e ditte individuali.</p>
        </div>
      </Blocco>

      <Blocco id="parole" titolo="Le parole degli appalti">
        <dl className={s.glossario}>
          {[...Object.values(GLOSSARIO), ...Object.values(PROCEDURE)].map((g) => <div key={g.nome}><dt>{g.nome}</dt><dd>{g.spiega}</dd></div>)}
        </dl>
      </Blocco>

      <Blocco id="fonti" titolo="Fonti e licenze">
        <ul className={s.fonti}>
          {FONTI.map((f) => (
            <li key={f.id}>
              <h3><a className="link-external" href={f.url} target="_blank" rel="noreferrer">{f.nome}</a></h3>
              <p>{f.ente}</p>
              <p>{f.uso}. Licenza: <a href={f.licenzaUrl} target="_blank" rel="noreferrer">{f.licenza}</a>.</p>
            </li>
          ))}
        </ul>
        <div className={s.prosa}>
          <p>I dati sui contratti sono dell&apos;Autorità nazionale anticorruzione. DVNS li ha uniti, ripuliti e riorganizzati. Questa rielaborazione è condivisa con la stessa licenza <a href={FONTI[0].licenzaUrl} target="_blank" rel="noreferrer">Creative Commons Attribuzione e Condividi allo stesso modo 4.0</a>. ANAC non ha approvato né verificato le nostre elaborazioni.</p>
        </div>
        <details className={s.dettagli}>
          <summary>Impronte dei file elaborati</summary>
          <p className={s.nota}>L&apos;impronta SHA-256 identifica in modo univoco ogni archivio usato.</p>
          <dl className={s.tecnici}>
            {p.impronte.map((i) => <div key={i.file}><dt>{ARCHIVI.find(([a]) => i.file.startsWith(a))?.[1] ?? "Archivio"} · {intero(i.righe)} righe</dt><dd className={s.codice}>{i.sha256}</dd></div>)}
          </dl>
        </details>
      </Blocco>
      <Fonte q={q} />
    </Pagina>
  );
}
