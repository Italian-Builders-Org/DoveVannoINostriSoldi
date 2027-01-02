import { edizione, percorso, percorsoContratto, percorsoEnte, percorsoImpresa } from "@/lib/dvns-appalti/anni";
import type { AppaltiStore } from "@/lib/dvns-appalti/lettore";
import type { Gruppo, Quadro, TipoAnomalia } from "@/lib/dvns-appalti/modello";
import { ENTI_MIN_CONTRATTI } from "@/lib/dvns-appalti/query";
import { hrefRicerca } from "@/lib/dvns-appalti/ricerca";
import { classificaEnti, quota, sintesi } from "@/lib/dvns-appalti/selettori";
import { accorcia, citaPersona, dataLunga, eCollettiva, euro, euroBreve, hhi, ilQuanto, intero, nomeLeggibile, nomePerAnalisi, pct, plurale, titoloContratto } from "@/lib/dvns-appalti/testo";
import { anomalia, FONTI, isAnomalia, nomeCategoria, nomeRegione, procedura, TIPI_ENTE } from "@/lib/dvns-appalti/voci";

import s from "./appalti.module.css";
import { Cascata } from "./cascata";
import { MappaPigra } from "./comandi";
import { Apertura, Barre, Cento, Confronto, Istogramma } from "./grafici";
import { Avviso, Blocco, Cifre, Classifica, coloreSettore, Fonte, Forum, Pagina, Testata, Vai } from "./parti";
import { livelloHhi } from "./soggetto";

type Dati<K extends "concentrazione" | "offerte" | "classifiche"> = Awaited<ReturnType<AppaltiStore[K]>>;
const su100 = (v: number) => pct(v * 100);
const GRUPPO_MIN = 10;

function Gruppi({ gruppi, nome, label }: { gruppi: Gruppo[]; nome: (k: string) => string; label: string }) {
  return (
    <Classifica numerata={false} scala={100} label={label} righe={gruppi.filter((g) => g.enti >= GRUPPO_MIN).map((g) => ({
      id: g.chiave, href: null, nome: nome(g.chiave), valore: g.media * 100, testo: su100(g.media),
      nota: `${plurale(g.enti, "ente", "enti")} · ${intero(g.oltre70)} almeno al 70%`,
    }))} />
  );
}

export function Concentrazione({ q, d, c }: { q: Quadro; d: Dati<"concentrazione">; c: Dati<"classifiche"> }) {
  const { anno } = q, t = d.totale;
  const enti = classificaEnti(d.enti, c.grandi, 12).righe;
  const tipi = d.tipi.filter((g) => g.chiave !== "fuori");
  const fuori = d.tipi.find((g) => g.chiave === "fuori");
  return (
    <Pagina>
      <Testata anno={anno} vista="concentrazione" titolo="Quanto pesano i primi fornitori di ogni ente">
        Un ente compra da molte imprese o concentra quasi tutto in poche mani? Guardiamo la quota che va ai primi tre fornitori.
      </Testata>
      {t ? (
        <>
          <Apertura cifra={su100(t.media)} lato={<Cento quota={t.media * 100} colore="var(--series-2)" label={`${Math.round(t.media * 100)} euro su 100 vanno ai primi tre fornitori`} />}>
            del valore aggiudicato da un ente va, in media, alle sue prime tre imprese. Il calcolo riguarda {intero(t.enti)} enti con almeno {ENTI_MIN_CONTRATTI} contratti aggiudicati nel {anno}.
          </Apertura>
          <Cifre label="I numeri della concentrazione" voci={[
            ["Enti esaminati", intero(t.enti), `su ${intero(q.kpi.enti)}`],
            ["Valore tipico", su100(t.mediana), "metà degli enti sta sopra, metà sotto"],
            ["Almeno il 70%", intero(t.oltre70), `enti (${pct(quota(t.oltre70, t.enti))})`],
            ["Concentrazione alta", intero(t.hhiAlto), "enti con indice sopra 2.500"],
          ]} />
        </>
      ) : <Avviso titolo="Dati non disponibili">Per il {anno} non ci sono enti con abbastanza contratti.</Avviso>}

      <Avviso titolo="Una concentrazione alta non è un'accusa">
        <p>Basta un solo contratto pluriennale, come la raccolta dei rifiuti, il trasporto scolastico o un grande cantiere, per portare quasi tutto il valore dell&apos;anno su un&apos;impresa. Anche energia e farmaci hanno pochi fornitori.</p>
      </Avviso>

      {t ? (
        <Blocco id="distribuzione" titolo="Come si distribuiscono gli enti" intro="Ogni colonna conta gli enti in base alla quota che va ai primi tre fornitori. In arancione quelli oltre l'80%.">
          <div className={s.dueUguali}>
            <Istogramma titolo="Enti per quota dei primi tre fornitori" evidenzia={[4]} fasce={t.fasce.map((n, i) => ({ nome: `${i * 20}-${i * 20 + 20}%`, valore: n, testo: intero(n) }))} />
            <div className={s.prosa}>
              <p>Accanto alla quota usiamo un indice di concentrazione che tiene conto di tutti i fornitori (indice di Herfindahl-Hirschman). Va da 0 a 10.000: più è alto, più il valore è raccolto in poche imprese.</p>
              <ul>
                <li>Sotto 1.500 la concentrazione è bassa.</li>
                <li>Tra 1.500 e 2.500 è media.</li>
                <li>Sopra 2.500 è alta.</li>
              </ul>
              <p className={s.nota}>Sono le fasce usate a lungo dalle autorità statunitensi per la concorrenza. Qui servono solo come riferimento.</p>
            </div>
          </div>
        </Blocco>
      ) : null}

      <Blocco id="tipi" titolo="Per tipo di ente" intro="Quota media dei primi tre fornitori. Enti dello stesso tipo comprano cose più simili tra loro.">
        <div className={s.stretto}>
          <Gruppi gruppi={tipi} nome={(k) => TIPI_ENTE[k]?.nome ?? k} label="Concentrazione media per tipo di ente" />
          <p className={s.nota}>Mostriamo i gruppi con almeno {GRUPPO_MIN} enti.{fuori ? ` ${intero(fuori.enti)} enti, in gran parte società fuori da IndicePA, non hanno un tipo: la loro media è ${su100(fuori.media)}.` : ""}</p>
        </div>
      </Blocco>

      <Blocco id="regioni" titolo="Regione per Regione" intro="Conta la sede dell'ente. Le differenze dipendono molto da quali enti ci sono e da quanto si compra attraverso centrali regionali.">
        <div className={s.conMappa}>
          <MappaPigra voci={d.regioni.filter((g) => g.enti >= GRUPPO_MIN).map((g) => ({ nome: g.chiave, valore: g.media, testo: su100(g.media), href: null }))} />
          <Gruppi gruppi={d.regioni} nome={nomeRegione} label="Concentrazione media per Regione" />
        </div>
      </Blocco>

      {enti.length ? (
        <Blocco id="enti" titolo="Gli enti con la concentrazione più alta" intro={`Ordinati per indice di concentrazione, tra quelli con almeno ${ENTI_MIN_CONTRATTI} contratti aggiudicati.`}>
          <ol className={s.contratti}>
            {enti.map((e) => (
              <li key={e.id} className={s.caso}>
                <div className={s.contrattoTesta}><span>{e.ipa ? e.tipo ?? "Ente pubblico" : "Ente fuori da IndicePA"}</span><span>{e.comune ?? ""}</span></div>
                <h3><Vai href={percorsoEnte(e, anno)}>{nomeLeggibile(e.nome)}</Vai></h3>
                <Confronto righe={[
                  ...(e.quotaPrima !== null ? [{ nome: "Primo fornitore", quota: e.quotaPrima * 100, colore: "var(--series-2)" }] : []),
                  ...(e.quotaTre !== null ? [{ nome: "Primi tre fornitori", quota: e.quotaTre * 100 }] : []),
                ]} />
                {e.primaImpresa?.nome ? <p className={s.casoChi}><span>Primo fornitore:</span> {eCollettiva(e.primaImpresa.nome) ? <Vai href={percorsoImpresa(e.primaImpresa.ref, anno) ?? "/appalti"}>{nomePerAnalisi(e.primaImpresa.nome)}</Vai> : <em>{nomePerAnalisi(e.primaImpresa.nome)}</em>}</p> : null}
                <p className={s.nota}>{plurale(e.aggiudicati, "contratto", "contratti")} per {euro(e.valore)}, {plurale(e.imprese, "fornitore", "fornitori")}.{e.hhi !== null ? ` Indice ${hhi(e.hhi)}, ${livelloHhi(e.hhi)}.` : ""}</p>
              </li>
            ))}
          </ol>
        </Blocco>
      ) : null}
      <Forum tipo="analisi" id={`concentrazione-${anno}`} titolo={`Concentrazione dei fornitori negli appalti ${anno}`} percorso={percorso(anno, "concentrazione")} />
      <Fonte q={q}>Le quote si calcolano sui contratti vinti da una sola impresa, senza gli importi non attendibili. Nella scheda di ogni ente c&apos;è il confronto con enti simili.</Fonte>
    </Pagina>
  );
}

export function OffertaUnica({ q, d }: { q: Quadro; d: Dati<"offerte"> }) {
  const { anno } = q, { ted, anac, ribassi } = d;
  const perSettore = (p: { nome: string; valore: number }[]) => p.map((x) => ({ nome: x.nome, quota: x.valore, colore: coloreSettore(x.nome.toUpperCase()) }));
  const principale = ted.totale ?? anac.totale;
  return (
    <Pagina>
      <Testata anno={anno} vista="offerta-unica" titolo="Gare con una sola offerta">
        Quando a una gara risponde una sola impresa, l&apos;ente non ha alternative tra cui scegliere.
      </Testata>
      {principale !== null ? (
        <Apertura cifra={pct(principale)} lato={<Confronto righe={perSettore(ted.totale !== null ? ted.settori : anac.settori)} />}>
          {ted.totale !== null
            ? `dei lotti di gara pubblicati nel ${anno} sulla Gazzetta europea degli appalti ha ricevuto una sola offerta.${ted.senzaQuadri !== null ? ` Senza gli accordi quadro la quota è ${ilQuanto(ted.senzaQuadri)}.` : ""}`
            : `delle gare registrate da ANAC nel ${anno} ha ricevuto una sola offerta.`}
        </Apertura>
      ) : <Avviso titolo="Dati non disponibili">Per il {anno} non abbiamo ancora gli indicatori sull&apos;offerta unica.</Avviso>}

      <Avviso titolo="Un'offerta sola ha molte spiegazioni">
        <p>Un farmaco coperto da brevetto o un ricambio originale si comprano da un solo produttore. Altrove pesano requisiti stretti, tempi brevi o prezzi poco convenienti. Il dato descrive il mercato e non dice che una gara sia irregolare.</p>
      </Avviso>

      {anac.settori.length ? (
        <Blocco id="anac" titolo="Nelle gare registrate da ANAC" intro={`Procedure aggiudicate da 40.000 euro in su, esclusi gli affidamenti diretti.${anac.totale !== null ? ` Nel complesso ${ilQuanto(anac.totale)} ha avuto una sola offerta ammessa.` : ""}`}
          azione={<Vai className="link-arrow" href="/appalti/concorrenza">Lo studio completo sulla concorrenza</Vai>}>
          <div className={s.treColonne}>
            <Barre titolo="Per tipo di contratto" punti={anac.settori} riferimento={anac.totale} />
            <Barre titolo="Per importo" punti={anac.fasce} riferimento={anac.totale} />
            <Barre titolo="Per criterio di scelta" punti={anac.criteri} riferimento={anac.totale} nota="Il criterio è spesso assente o compilato in modo poco uniforme." />
          </div>
          {anac.totale !== null ? <p className={s.nota}><i className={s.tacca} aria-hidden="true" /> La tacca scura indica il valore di tutte le gare ({pct(anac.totale)}).</p> : null}
          {anac.perSettore.length ? (
            <details className={s.dettagli}>
              <summary>Per importo, dentro ogni tipo di contratto</summary>
              <div className={s.treColonne}>{anac.perSettore.map((g) => <Barre key={g.nome} titolo={g.nome} punti={g.punti} />)}</div>
            </details>
          ) : null}
        </Blocco>
      ) : null}

      {ribassi.length > 1 ? (
        <Blocco id="ribassi" titolo="Più offerte, sconti più alti" intro={`Con una sola offerta lo sconto tipico sulla base di gara è ${ilQuanto(ribassi[0].valore)}; con ${ribassi[ribassi.length - 1].nome.toLowerCase()} è ${ilQuanto(ribassi[ribassi.length - 1].valore)}.`}>
          <div className={s.stretto}>
            <Istogramma titolo="Ribasso mediano secondo il numero di offerte" evidenzia={[0]} fasce={ribassi.map((r) => ({ nome: r.nome, valore: r.valore, testo: pct(r.valore) }))} />
            <p className={s.nota}>È un legame statistico: le gare con molte offerte sono spesso anche di tipo diverso. I ribassi dall&apos;80% in su sono esclusi perché quasi sempre errori.</p>
          </div>
        </Blocco>
      ) : null}

      {anac.regioni.length ? (
        <Blocco id="regioni" titolo="Regione per Regione" intro="Quota di gare ANAC con una sola offerta. Il confronto risente di che cosa si compra in ogni territorio.">
          <div className={s.conMappa}>
            <MappaPigra voci={anac.regioni.map((r) => ({ nome: r.nome, valore: r.valore, testo: pct(r.valore), href: null }))} />
            <div>
              <Barre titolo="Dalla quota più alta alla più bassa" punti={anac.regioni} riferimento={anac.totale} nota="Trento e Bolzano sono contate a parte e non compaiono sulla mappa." />
            </div>
          </div>
        </Blocco>
      ) : null}

      {ted.settori.length ? (
        <Blocco id="ted" titolo="Sulla Gazzetta europea" intro="Qui si pubblicano soprattutto le gare più grandi, sopra le soglie europee. Contiamo i lotti per cui l'avviso indica il numero di offerte."
          azione={<Vai className="link-arrow" href="/appalti/ted">Gli avvisi europei</Vai>}>
          <div className={s.treColonne}>
            <Barre titolo="Per area geografica" punti={ted.aree} riferimento={ted.totale} />
            <Barre titolo="Per valore, gare a lotto unico" punti={ted.fasce} riferimento={ted.totale} />
            <div className={s.lato}>
              <Barre titolo="Per procedura" punti={ted.procedure} riferimento={ted.totale} />
              <Barre titolo="Per tipo di accordo" punti={ted.forma} riferimento={ted.totale} />
            </div>
          </div>
          {ted.committenti.length ? <details className={s.dettagli}><summary>Per tipo di committente</summary><Barre titolo="Lotti con una sola offerta" punti={ted.committenti} riferimento={ted.totale} nota="Alcuni gruppi contano pochi lotti: le loro percentuali oscillano facilmente." /></details> : null}
        </Blocco>
      ) : null}

      <Blocco id="perche" titolo="Perché le due fonti danno numeri diversi">
        <div className={s.prosa}>
          <ul>
            <li>Per ANAC contiamo le procedure aggiudicate da 40.000 euro in su, esclusi gli affidamenti diretti. Un&apos;offerta sola significa una sola offerta ammessa.</li>
            <li>La Gazzetta europea (TED) riguarda soprattutto gli appalti sopra soglia europea. Sono escluse le procedure negoziate senza bando e molti avvisi non riportano il numero di offerte.</li>
          </ul>
        </div>
      </Blocco>
      <Forum tipo="analisi" id={`offerta-unica-${anno}`} titolo={`Gare con una sola offerta nel ${anno}`} percorso={percorso(anno, "offerta-unica")} />
      <Fonte q={q}>Indicatori sull&apos;offerta unica da ANAC e da <a href={FONTI[3].url} target="_blank" rel="noreferrer">TED, Ufficio delle pubblicazioni dell&apos;Unione europea</a>{q.provenance.offertaUnicaAl ? `, aggiornati al ${dataLunga(q.provenance.offertaUnicaAl)}` : ""}.</Fonte>
    </Pagina>
  );
}

function Tipi({ tipi, anno }: { tipi: TipoAnomalia[]; anno: number }) {
  const max = Math.max(...tipi.map((t) => t.dichiarato), 1);
  return (
    <ul className={s.tipiAnomalia}>
      {tipi.map((t) => {
        const a = anomalia(t.flag, t.esclusa);
        return (
          <li key={t.flag} data-esclusa={t.esclusa ? "" : undefined}>
            <div className={s.tipoTesta}><h3>{a.nome}</h3><strong>{euro(t.dichiarato)}</strong></div>
            <i className={s.traccia} aria-hidden="true"><b style={{ width: `${Math.max(0, (100 * t.dichiarato) / max)}%` }} /></i>
            <p>{a.spiega}</p>
            <p className={s.tipoPiede}><span>{plurale(t.contratti, "contratto", "contratti")}</span>{isAnomalia(t.flag) ? <Vai className="link-arrow" href={hrefRicerca({ anno, anomalia: t.flag })}>Vedi i contratti</Vai> : null}</p>
          </li>
        );
      })}
    </ul>
  );
}

export function Anomalie({ q, c }: { q: Quadro; c: Dati<"classifiche"> }) {
  const { anno, kpi: k } = q, t = sintesi(q).anomali;
  const casi = edizione(anno)?.casiDaVerificare ?? [];
  const categorie = q.voci.cpv_division.filter((v) => v.anomali > 0).sort((a, b) => b.anomali - a.anomali).slice(0, 8);
  const esempi = q.esempi.filter((e) => !citaPersona(e.oggetto)).slice(0, 8);
  return (
    <Pagina>
      <Testata anno={anno} vista="importi-anomali" titolo="Gli importi che non tornano">
        Bastano pochi contratti con cifre sbagliate per gonfiare il valore di tutti gli appalti. Li abbiamo cercati e messi da parte.
      </Testata>
      <Apertura cifra={k.valoreAnomali >= 1e9 ? <>{euro(k.valoreAnomali).split(" ")[0]}<span> miliardi €</span></> : euro(k.valoreAnomali)} lato={<Confronto righe={[
        { nome: "Quota dei contratti", quota: t.quotaContratti ?? 0, testo: pct(t.quotaContratti, 2) },
        { nome: "Quota del valore dichiarato", quota: t.quotaValore ?? 0, colore: "var(--series-2)" },
      ]} />}>
        dichiarati in {plurale(k.anomali, "contratto", "contratti")} su {intero(k.contratti)}. Senza questi importi il valore aggiudicato nel {anno} scende da {euroBreve(k.dichiarato)} a {euroBreve(k.valore)}.
      </Apertura>

      <Blocco id="conti" titolo="Dal dichiarato al valore che usiamo">
        <div className={s.dueColonne}>
          <Cascata k={k} />
          <div className={s.prosa}>
            <p>Gli importi li scrivono gli enti quando comunicano l&apos;esito ad ANAC. Qualche zero in più, i centesimi senza virgola o il tetto di una convenzione nazionale copiato su un piccolo ordine passano spesso inosservati.</p>
            <p>Per chi legge i dati aperti fa una grande differenza: classifiche, medie e confronti tra territori cambiano per colpa di poche righe. Correggere questi errori alla fonte renderebbe più affidabile ogni analisi sugli appalti.</p>
            <p>Non cancelliamo nulla. Ogni contratto escluso resta consultabile con il motivo.</p>
          </div>
        </div>
      </Blocco>

      <Blocco id="esclusi" titolo="Che cosa escludiamo dai totali" intro="Regole automatiche e uguali per tutti. Possono escludere anche qualche importo corretto."
        azione={<Vai className="link-arrow" href={hrefRicerca({ anno, anomalia: "esclusi" })}>Tutti gli importi esclusi</Vai>}>
        <Tipi tipi={q.anomalie.filter((a) => a.esclusa)} anno={anno} />
      </Blocco>

      {esempi.length ? (
        <Blocco id="esempi" titolo="Gli esempi più grandi" intro="Con ogni probabilità sono errori di registrazione. Non dicono nulla sulla correttezza dell'ente o dell'impresa.">
          <ol className={s.contratti}>
            {esempi.map((e) => (
              <li key={e.cig} className={s.caso}>
                <div className={s.contrattoTesta}><span>{anomalia(e.flag, true).nome}</span></div>
                <h3><Vai href={percorsoContratto(e.cig, anno)} className={s.esteso}>{accorcia(titoloContratto({ oggetto: e.oggetto, cpvNome: null, categoria: null }), 110)}</Vai></h3>
                <dl className={s.chi}>
                  <div><dt>Chi compra</dt><dd>{nomeLeggibile(e.ente) || "Non indicato"}</dd></div>
                  {e.impresa ? <div><dt>Chi vince</dt><dd>{nomePerAnalisi(e.impresa)}</dd></div> : null}
                  <div><dt>Come</dt><dd>{procedura(e.procedura).nome}</dd></div>
                </dl>
                <dl className={s.casoCifre}>
                  <div><dt>Dichiarato</dt><dd><s>{euro(e.dichiarato)}</s></dd></div>
                  <div><dt>Base di gara</dt><dd>{euro(e.base)}</dd></div>
                </dl>
              </li>
            ))}
          </ol>
        </Blocco>
      ) : null}

      {categorie.length ? (
        <Blocco id="categorie" titolo="Dove capitano più spesso" intro="Numero di contratti esclusi per categoria.">
          <div className={s.stretto}>
            <Classifica numerata={false} label="Contratti esclusi per categoria" righe={categorie.map((v) => ({
              id: v.chiave, nome: nomeCategoria(v.chiave, v.nome), valore: v.anomali, testo: intero(v.anomali),
              href: /^\d{2}$/.test(v.chiave) ? hrefRicerca({ anno, cpv: v.chiave, anomalia: "esclusi" }) : null,
              nota: `${pct(quota(v.anomali, v.contratti), 2)} dei contratti della categoria`,
            }))} />
          </div>
        </Blocco>
      ) : null}

      <Blocco id="avvisi" titolo="Che cosa teniamo, con un avviso" intro={`${plurale(k.avvisi, "contratto ha", "contratti hanno")} un importo insolito ma possibile. Restano nei totali.`}>
        <Tipi tipi={q.anomalie.filter((a) => !a.esclusa)} anno={anno} />
        {c.grandi.length ? (
          <div className={s.lato}>
            <h3 className={s.sottotitolo}>I grandi affidamenti</h3>
            {c.grandi.map((g) => (
              <Vai key={g.cig} href={percorsoContratto(g.cig, anno)} className={s.esempio}>
                <small>{nomeLeggibile(g.ente.nome)}</small>
                <span>{accorcia(titoloContratto(g), 110)}</span>
                <span className={s.esempioCifre}><strong>{euro(g.importo)}</strong>{casi.includes(g.cig) ? <span className={s.segnale} data-grave="">Importo da verificare</span> : <span>fuori dalle classifiche</span>}</span>
              </Vai>
            ))}
            {casi.length ? <p className={s.nota}>Quando un importo appare insolitamente alto per l&apos;oggetto del contratto lo segnaliamo a mano, in attesa di una verifica. Resta nei totali ma esce dalle classifiche.</p> : null}
          </div>
        ) : null}
      </Blocco>
      <Forum tipo="analisi" id={`importi-anomali-${anno}`} titolo={`Importi anomali negli appalti ${anno}`} percorso={percorso(anno, "importi-anomali")} />
      <Fonte q={q}>Nessuna regola automatica trova tutti gli errori: qualche importo sbagliato può essere rimasto nei totali.</Fonte>
    </Pagina>
  );
}
