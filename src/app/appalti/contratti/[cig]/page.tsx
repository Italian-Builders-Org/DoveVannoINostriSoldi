import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { cache, type ReactNode } from "react";

import s from "@/components/dvns-appalti/appalti.module.css";
import { Aiuto, Avviso, coloreSettore, Fonte, Forum, NonDisponibile, Pagina, Schede, Settore, tono, Vai } from "@/components/dvns-appalti/parti";
import { Icon } from "@/components/icons";
import { anacCigUrl, annoPubblicato, edizione, normalizzaCig, percorso, percorsoContratto, percorsoEnte, percorsoImpresa } from "@/lib/dvns-appalti/anni";
import type { Contratto } from "@/lib/dvns-appalti/modello";
import { hrefRicerca, type Parametri } from "@/lib/dvns-appalti/ricerca";
import { accorcia, dataLunga, euro, euroEsatto, fraseContratto, formaContratto, intero, leggibile, motivoAnomalia, nomeLeggibile, pct, proceduraFonte, titoloContratto, vincitoreBreve } from "@/lib/dvns-appalti/testo";
import { anomalia, CATEGORIE, isSettore, nomeCategoria, procedura, SETTORI } from "@/lib/dvns-appalti/voci";
import { appalti, appaltiConfigurati, facoltativo } from "@/lib/dvns-appalti-store";
import { publicPageMetadata } from "@/lib/page-metadata";

export const maxDuration = 15;
type Props = { params: Promise<{ cig: string }>; searchParams: Promise<Parametri> };
const robots = { index: false, follow: false };

const carica = cache(async (cig: string, anno: number | null) => {
  try { return { ok: true as const, d: await appalti.contratto(cig, anno ?? undefined) }; } catch { return { ok: false as const, d: null }; }
});
async function leggi({ params, searchParams }: Props) {
  const [{ cig: grezzo }, sp] = await Promise.all([params, searchParams]);
  const cig = normalizzaCig(grezzo);
  if (!cig) notFound();
  const anno = typeof sp.anno === "string" ? annoPubblicato(sp.anno) : null;
  return { grezzo, cig, anno, ...(await carica(cig, anno)) };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { cig, d } = await leggi(props);
  if (!d) return { title: `Contratto ${cig}`, robots };
  return publicPageMetadata({
    path: percorsoContratto(cig, d.anno), title: `${accorcia(titoloContratto(d.contratto), 70)} (CIG ${cig})`,
    description: accorcia(fraseContratto(d.contratto, d.anno), 200), image: "/og/dvns-appalti.jpg", robots,
  });
}

const ATTRIBUZIONE: Record<string, string> = {
  "single-operator": "Un solo vincitore", multipart: "Più vincitori insieme", ambiguous: "Vincitore non identificabile con certezza", "no-awardee": "Nessun vincitore pubblicato",
};
const soldi = (v: number | null) => (v === null ? "Non disponibile" : euroEsatto(v));

function Fatto({ nome, aiuto, children, nota }: { nome: string; aiuto?: ReactNode; children: ReactNode; nota?: ReactNode }) {
  return <div><dt>{nome}{aiuto}</dt><dd>{children}{nota ? <small>{nota}</small> : null}</dd></div>;
}

function Segnalazione({ c, anno }: { c: Contratto; anno: number }) {
  const metodo = <Vai href={percorso(anno, "importi-anomali")}>Perché alcuni importi sono segnalati</Vai>;
  if (edizione(anno)?.casiDaVerificare.includes(c.cig)) {
    return (
      <Avviso grave titolo="Importo da verificare">
        <p>L&apos;importo dichiarato è insolitamente alto per questo tipo di contratto. I controlli automatici lo lasciano nei totali, ma la cifra va verificata. Per prudenza lo teniamo fuori dalle classifiche. Verifica sulla scheda ANAC e negli atti dell&apos;ente.</p>
        <p>{metodo}</p>
      </Avviso>
    );
  }
  if (!c.anomalia) return null;
  const a = anomalia(c.anomalia, c.escluso), motivo = motivoAnomalia(c);
  return (
    <Avviso grave={c.escluso} titolo={c.escluso ? "Importo escluso dai totali" : a.nome}>
      {c.escluso ? <p><b>{a.nome}.</b></p> : null}
      {motivo ? <p>{motivo}</p> : null}
      <p>{a.spiega} {c.escluso ? "Il contratto resta consultabile, ma il suo importo non entra nelle somme." : "L'importo resta nei totali."}</p>
      <p>{metodo}</p>
    </Avviso>
  );
}

export default async function ContrattoPage(props: Props) {
  const { grezzo, cig, anno: chiesto, ok, d } = await leggi(props);
  if (!ok || !appaltiConfigurati()) return <NonDisponibile titolo={`Contratto ${cig}`} href={percorsoContratto(cig)} />;
  if (!d) notFound();
  if (grezzo !== cig) redirect(percorsoContratto(cig, chiesto ?? undefined));
  const { contratto: c, anno, vincitori } = d;
  const q = await facoltativo(() => appalti.quadro(anno));

  const titolo = titoloContratto(c), breve = accorcia(titolo, 100);
  const cifra = !c.aggiudicato ? c.base : c.escluso ? c.dichiarato : c.importo;
  const proc = procedura(c.procedura);
  const ente = nomeLeggibile(c.ente.nome) || "Ente non indicato";
  const hrefEnte = percorsoEnte(c.ente, anno);
  const hrefImpresa = percorsoImpresa(c.impresa?.ref, anno);
  const cat = c.categoria && CATEGORIE[c.categoria] ? c.categoria : null;
  const luogo = [c.ente.comune, c.regione].filter(Boolean).join(", ");
  const ribasso = c.importo !== null && c.base && c.importo <= c.base && !c.accordoQuadro && !c.daAccordoQuadro && c.aggiudicazioni <= 1 ? (100 * (c.base - c.importo)) / c.base : null;
  const piuAggiudicazioni = new Set(vincitori.map((v) => v.aggiudicazione)).size > 1;
  const tecnici: [string, ReactNode][] = [
    ["CIG", c.cig],
    ["Identificativo dell'aggiudicazione", c.idAggiudicazione ?? "Non disponibile"],
    ["Numero di aggiudicazioni", intero(c.aggiudicazioni)],
    ["Pubblicazione del CIG", dataLunga(c.pubblicato)],
    ["Data di aggiudicazione", dataLunga(c.aggiudicatoIl)],
    ["Codice CPV", c.cpv ?? "Non disponibile"],
    ["Descrizione CPV", leggibile(c.cpvNome) || "Non disponibile"],
    ["Procedura nella fonte", proceduraFonte(c.proceduraFonte)],
    ["Modalità nella fonte", c.formaFonte && c.formaFonte !== "ND" ? leggibile(c.formaFonte) : "Non disponibile"],
    ["Stato del CIG", leggibile(c.stato) || "Non disponibile"],
    ["Base di gara dichiarata", soldi(c.baseDichiarata)],
    ["Importo aggiudicato dichiarato", soldi(c.dichiarato)],
    ["Importo usato nei totali", c.escluso ? "Escluso" : soldi(c.importo)],
    ["Attribuzione", (c.attribuzione && ATTRIBUZIONE[c.attribuzione]) || "Non disponibile"],
    ["Codice IPA dell'ente", c.ente.ipa ?? "Ente non presente in IndicePA"],
  ];

  return (
    <Pagina>
      <Schede anno={anno} />
      <article className={s.dettaglio} style={tono(coloreSettore(c.settore))}>
        <header className={s.dettaglioTesta}>
          <h1>{breve}</h1>
          <p className={s.dettaglioTipo}>
            <Settore valore={c.settore} />
            {cat ? <Vai href={hrefRicerca({ anno, cpv: cat })}>{nomeCategoria(cat)}</Vai> : null}
          </p>
          <p className={s.frase} data-sintesi="">{fraseContratto(c, anno)}</p>
        </header>

        <div className={s.dettaglioCorpo}>
          <div className={s.dettaglioLato}>
            <div className={s.cartellino}>
              <p className={s.cartellinoNome}>{!c.aggiudicato ? "Base di gara" : c.escluso ? "Importo dichiarato" : c.accordoQuadro ? "Tetto massimo" : "Importo aggiudicato"} {c.aggiudicato ? <Aiuto id="aiuto-importo" voce={c.accordoQuadro ? "accordoQuadro" : "importo"} /> : null}</p>
              <p className={s.cartellinoCifra} data-escluso={c.escluso ? "" : undefined} data-vuoto={cifra === null ? "" : undefined}>{euro(cifra)}</p>
              {cifra !== null && Math.abs(cifra) >= 1e6 ? <p className={s.nota}>{euroEsatto(cifra)}</p> : null}
              {c.aggiudicato && !c.accordoQuadro && (c.base ?? c.baseDichiarata) !== null ? (
                <p className={s.cartellinoBase}>Base di gara <strong>{euro(c.base ?? c.baseDichiarata)}</strong>{ribasso !== null && ribasso >= 0.1 ? <span>{pct(ribasso)} in meno</span> : null}</p>
              ) : null}
              <p className={s.nota}>{c.escluso ? "Cifra presente nella fonte, esclusa dai nostri totali." : c.aggiudicato ? "Valore dichiarato dall'ente, non un pagamento." : "È la cifra messa a gara. L'aggiudicazione non risulta ancora."}</p>
            </div>
            <Segnalazione c={c} anno={anno} />
          </div>

          <div className={s.dettaglioFatti}>
            <h2 className="sr-only">In breve</h2>
            <dl className={s.fatti} data-grandi="">
              <Fatto nome="Chi compra" nota={luogo || undefined}><Vai href={hrefEnte}>{ente}</Vai></Fatto>
              <Fatto nome="Chi vince" aiuto={c.condiviso ? <Aiuto id="aiuto-condiviso" voce="raggruppamento" /> : null}>
                {hrefImpresa && c.vincitori <= 1 ? <Vai href={hrefImpresa}>{vincitoreBreve(c)}</Vai> : vincitori.length > 1 ? <a href="#vincitori">{vincitoreBreve(c)}</a> : vincitoreBreve(c)}
              </Fatto>
              <Fatto nome="Che cosa" aiuto={<Aiuto id="aiuto-cpv" voce="cpv" />} nota={isSettore(c.settore) ? SETTORI[c.settore].spiega : undefined}>
                {leggibile(c.cpvNome) || nomeCategoria(c.categoria)}
              </Fatto>
              <Fatto nome={c.aggiudicato ? "Come è stato scelto" : "Come si sceglie"} aiuto={<Aiuto id="aiuto-proc" nome={proc.nome}>{c.proceduraFonte ? `Nella fonte ANAC: ${proceduraFonte(c.proceduraFonte)}.` : proc.spiega}</Aiuto>} nota={proc.spiega}>{proc.nome}</Fatto>
              <Fatto nome="Quando" nota={c.aggiudicatoIl && c.pubblicato ? `CIG pubblicato il ${dataLunga(c.pubblicato)}` : !c.aggiudicatoIl && c.pubblicato ? "Data di pubblicazione del CIG" : undefined}>
                {c.aggiudicatoIl ? `Aggiudicato il ${dataLunga(c.aggiudicatoIl)}` : dataLunga(c.pubblicato)}
              </Fatto>
              <Fatto nome="Tipo di accordo" aiuto={c.accordoQuadro || c.daAccordoQuadro ? <Aiuto id="aiuto-aq" voce="accordoQuadro" /> : null}>{formaContratto(c)}</Fatto>
              {c.pnrr ? <Fatto nome="Finanziamento" aiuto={<Aiuto id="aiuto-pnrr" voce="pnrr" />}>Cita il PNRR</Fatto> : null}
            </dl>
            {breve !== titolo ? <div className={s.lato}><h2 className={s.sottotitolo}>La descrizione completa</h2><p className={s.descrizione}>{titolo}</p></div> : null}
            {!c.oggetto ? <p className={s.nota}>Per questo contratto non abbiamo la descrizione originale. Il titolo viene dalla categoria indicata dall&apos;ente; i dettagli possono essere sulla scheda ANAC.</p> : null}
          </div>
        </div>

        {vincitori.length > 1 || (vincitori.length === 1 && vincitori[0].condiviso) ? (
          <section id="vincitori" className={s.blocco} aria-labelledby="vincitori-t">
            <div className={s.bloccoTesta}><div>
              <h2 id="vincitori-t">{vincitori.length > 1 ? `I ${vincitori.length} vincitori` : "Il vincitore"}</h2>
              <p>{piuAggiudicazioni ? "Per questo codice risultano più aggiudicazioni." : "Hanno vinto insieme. I dati non dicono quanto spetta a ciascuna impresa, quindi l'importo si conta una volta sola e non è attribuito a nessuna."}</p>
            </div></div>
            <ul className={s.vincitori}>
              {vincitori.map((v) => (
                <li key={`${v.aggiudicazione}-${v.ref}`}>
                  <Vai href={percorsoImpresa(v.ref, anno) ?? "/appalti"} className={s.esteso}>{nomeLeggibile(v.nome) || "Impresa senza nome"}</Vai>
                  <small>{v.condiviso ? "Insieme ad altre imprese" : v.attribuito !== null ? euro(v.attribuito) : "Importo non attribuito"}</small>
                  <Icon name="chevron-right" size={16} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className={s.blocco} aria-labelledby="altri-t">
          <div className={s.bloccoTesta}><div><h2 id="altri-t">Altri contratti</h2></div></div>
          <ul className={s.ingressi}>
            <li><Vai href={hrefRicerca({ anno, ente: c.ente.id })}><Icon name="institutions" size={22} /><span><strong>Dello stesso ente</strong><small>{ente}</small></span><Icon name="chevron-right" size={16} /></Vai></li>
            {c.impresa ? <li><Vai href={hrefRicerca({ anno, impresa: c.impresa.ref })}><Icon name="business" size={22} /><span><strong>Della stessa impresa</strong><small>{nomeLeggibile(c.impresa.nome)}</small></span><Icon name="chevron-right" size={16} /></Vai></li> : null}
            {c.impresa ? <li><Vai href={hrefRicerca({ anno, ente: c.ente.id, impresa: c.impresa.ref })}><Icon name="swap" size={22} /><span><strong>Tra questo ente e questa impresa</strong><small>Tutti i contratti del {anno}</small></span><Icon name="chevron-right" size={16} /></Vai></li> : null}
            {cat ? <li><Vai href={hrefRicerca({ anno, cpv: cat, regione: c.regione })}><Icon name="list" size={22} /><span><strong>Nella stessa categoria</strong><small>{nomeCategoria(cat)}{c.regione ? `, ${c.regione}` : ""}</small></span><Icon name="chevron-right" size={16} /></Vai></li> : null}
          </ul>
        </section>

        <section className={s.blocco} aria-labelledby="tecnici-t">
          <div className={s.bloccoTesta}>
            <div><h2 id="tecnici-t">Dati tecnici</h2><p>Codice CIG <strong className={s.codice}>{c.cig}</strong> <Aiuto id="aiuto-cig" voce="cig" /></p></div>
            <a className="link-external" href={anacCigUrl(c.cig)} target="_blank" rel="noreferrer">Scheda ufficiale su ANAC</a>
          </div>
          <details className={s.dettagli}>
            <summary>Tutti i campi registrati</summary>
            <dl className={s.tecnici}>{tecnici.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          </details>
        </section>
        <Forum tipo="contratto" id={c.cig} titolo={`${accorcia(titolo, 90)} (CIG ${c.cig})`} percorso={percorsoContratto(c.cig, anno)} />
      </article>
      {q ? <Fonte q={q} /> : null}
    </Pagina>
  );
}
