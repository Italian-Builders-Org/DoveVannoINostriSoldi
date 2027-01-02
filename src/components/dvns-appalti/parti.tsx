import Link from "next/link";
import type { AnchorHTMLAttributes, CSSProperties, ReactNode } from "react";

import { DataUnavailableNotice } from "@/components/data-unavailable-notice";
import { Icon, type IconName } from "@/components/icons";
import { InfoTooltip } from "@/components/info-tooltip";
import { ANNO_PREDEFINITO, anniDisponibili, edizione, percorso, percorsoContratto, percorsoEnte, percorsoImpresa, type Vista } from "@/lib/dvns-appalti/anni";
import { linkForum, type RiferimentoForum } from "@/lib/dvns-appalti/forum";
import type { Contratto, Ente, Impresa, Quadro } from "@/lib/dvns-appalti/modello";
import { hrefRicerca } from "@/lib/dvns-appalti/ricerca";
import { accorcia, dataBreve, dataLunga, euro, intero, nomeLeggibile, plurale, titoloContratto, vincitoreBreve } from "@/lib/dvns-appalti/testo";
import { anomalia, FONTI, GLOSSARIO, isSettore, nomeCategoria, nomeSettore, procedura, type Settore } from "@/lib/dvns-appalti/voci";

import s from "./appalti.module.css";
import { SchedaInVista } from "./comandi";

export const ICONA_SETTORE: Record<Settore, IconName> = { FORNITURE: "package", LAVORI: "helmet", SERVIZI: "wrench" };
export const coloreSettore = (v: string | null) =>
  v === "FORNITURE" ? "var(--series-1)" : v === "LAVORI" ? "var(--series-2)" : v === "SERVIZI" ? "var(--series-3)" : "var(--chart-context)";
export const tono = (c: string) => ({ "--tono": c }) as CSSProperties;

/** Collegamento interno senza precaricamento: gli elenchi hanno molte destinazioni. */
export function Vai({ href, children, className, ...rest }: { href: string; children: ReactNode; className?: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  return <Link prefetch={false} href={href} className={className} {...rest}>{children}</Link>;
}

export function Settore({ valore }: { valore: string | null }) {
  return (
    <span className={s.settore} style={tono(coloreSettore(valore))}>
      <Icon name={isSettore(valore) ? ICONA_SETTORE[valore] : "file"} size={16} />
      {nomeSettore(valore)}
    </span>
  );
}

export function Aiuto({ id, voce, nome, children }: { id: string; voce?: keyof typeof GLOSSARIO; nome?: string; children?: ReactNode }) {
  const titolo = nome ?? (voce ? GLOSSARIO[voce].nome : "");
  return <InfoTooltip id={id} label={`Che cosa significa: ${titolo}`}><b>{titolo}</b><span>{children ?? (voce ? GLOSSARIO[voce].spiega : null)}</span></InfoTooltip>;
}

export const daVerificare = (cig: string, anno: number) => edizione(anno)?.casiDaVerificare.includes(cig) ?? false;

export function Segnale({ c, anno }: { c: Contratto; anno: number }) {
  if (daVerificare(c.cig, anno)) return <span className={s.segnale} data-grave=""><Icon name="alert" size={14} />Importo da verificare</span>;
  if (!c.anomalia) return null;
  return <span className={s.segnale} data-grave={c.escluso ? "" : undefined}><Icon name={c.escluso ? "alert" : "info"} size={14} />{c.escluso ? "Importo escluso dai totali" : anomalia(c.anomalia).nome}</span>;
}

export function Importo({ c }: { c: Contratto }) {
  if (!c.aggiudicato) return <span className={s.importo} data-vuoto="">{c.base !== null ? <><strong>{euro(c.base)}</strong><small>base di gara</small></> : <small>Importo non disponibile</small>}</span>;
  if (c.escluso) return <span className={s.importo} data-escluso=""><strong>{euro(c.dichiarato)}</strong><small>dichiarato, non attendibile</small></span>;
  if (c.importo === null) return <span className={s.importo} data-vuoto=""><small>Importo non disponibile</small></span>;
  return <span className={s.importo}><strong>{euro(c.importo)}</strong>{c.accordoQuadro ? <small>tetto massimo</small> : c.condiviso ? <small>in tutto</small> : null}</span>;
}

export function SchedaContratto({ c, anno, senza }: { c: Contratto; anno: number; senza?: "ente" | "impresa" }) {
  return (
    <li className={s.contratto} style={tono(coloreSettore(c.settore))} data-contratto={c.cig}>
      <div className={s.contrattoTesta}>
        <Settore valore={c.settore} />
        <span>{dataBreve(c.aggiudicatoIl ?? c.pubblicato)}</span>
      </div>
      <h3><Vai href={percorsoContratto(c.cig, anno)} className={s.esteso}>{accorcia(titoloContratto(c), 150)}</Vai></h3>
      {c.categoria && c.oggetto ? <p className={s.categoria}>{nomeCategoria(c.categoria)}</p> : null}
      <dl className={s.chi}>
        {senza !== "ente" ? <div><dt>Chi compra</dt><dd>{nomeLeggibile(c.ente.nome) || "Ente non indicato"}</dd></div> : null}
        {senza !== "impresa" ? <div><dt>Chi vince</dt><dd data-vuoto={c.impresa ? undefined : ""}>{vincitoreBreve(c)}</dd></div> : null}
        <div><dt>Come</dt><dd>{procedura(c.procedura).nome}</dd></div>
      </dl>
      <div className={s.contrattoPiede}>
        <Importo c={c} />
        <span className={s.etichette}>
          <Segnale c={c} anno={anno} />
          {c.accordoQuadro ? <span className={s.etichetta}>Accordo quadro</span> : null}
          {c.condiviso ? <span className={s.etichetta}>Più vincitori</span> : null}
          {c.pnrr ? <span className={s.etichetta}>PNRR</span> : null}
        </span>
      </div>
    </li>
  );
}

export function ElencoContratti({ righe, anno, senza, label }: { righe: readonly Contratto[]; anno: number; senza?: "ente" | "impresa"; label: string }) {
  return <ol className={s.contratti} aria-label={label}>{righe.map((c) => <SchedaContratto key={c.cig} c={c} anno={anno} senza={senza} />)}</ol>;
}

export type RigaClassifica = { id: string; href: string | null; nome: string; nota?: string; valore: number; testo?: string };
export function Classifica({ righe, label, numerata = true, da = 0, scala }: { righe: readonly RigaClassifica[]; label: string; numerata?: boolean; da?: number; scala?: number }) {
  const max = scala ?? Math.max(...righe.map((r) => r.valore), 1);
  const rif = Math.max(...righe.map((r) => r.valore), 0);
  return (
    <ol className={s.classifica} aria-label={label} start={da + 1}>
      {righe.map((r, i) => (
        <li key={r.id}>
          {numerata ? <span className={s.posto} aria-hidden="true">{da + i + 1}</span> : null}
          <span className={s.classificaNome}>
            {r.href ? <Vai href={r.href} className={s.esteso}>{r.nome}</Vai> : <span>{r.nome}</span>}
            {r.nota ? <small>{r.nota}</small> : null}
          </span>
          <strong>{r.testo ?? euro(r.valore, rif)}</strong>
          <i aria-hidden="true"><b style={{ width: `${Math.max(0, Math.min(100, (100 * r.valore) / max))}%` }} /></i>
        </li>
      ))}
    </ol>
  );
}

export const rigaImpresa = (i: Impresa, anno: number = ANNO_PREDEFINITO): RigaClassifica => ({
  id: i.ref, href: percorsoImpresa(i.ref, anno), nome: nomeLeggibile(i.nome), valore: i.valore,
  nota: `${plurale(i.contratti, "contratto", "contratti")} con ${plurale(i.enti, "ente", "enti")}`,
});
export const rigaEnte = (e: Ente, anno: number): RigaClassifica => ({
  id: e.id, href: percorsoEnte(e, anno), nome: nomeLeggibile(e.nome), valore: e.valore,
  nota: [e.comune, plurale(e.contratti, "contratto", "contratti")].filter(Boolean).join(" · "),
});

export function Cifre({ voci, label }: { voci: readonly (readonly [string, ReactNode, ReactNode?])[]; label: string }) {
  return (
    <dl className={s.cifre} aria-label={label} data-n={voci.length}>
      {voci.map(([k, v, n]) => <div key={k}><dt>{k}</dt><dd>{v}</dd>{n ? <dd className={s.cifraNota}>{n}</dd> : null}</div>)}
    </dl>
  );
}

export function Blocco({ id, titolo, intro, children, azione }: { id: string; titolo: string; intro?: ReactNode; children: ReactNode; azione?: ReactNode }) {
  return (
    <section id={id} className={s.blocco} aria-labelledby={`${id}-t`}>
      <div className={s.bloccoTesta}>
        <div><h2 id={`${id}-t`}>{titolo}</h2>{intro ? <p>{intro}</p> : null}</div>
        {azione}
      </div>
      {children}
    </section>
  );
}

export function Avviso({ titolo, children, grave = false }: { titolo: string; children: ReactNode; grave?: boolean }) {
  return (
    <aside className={s.avviso} data-grave={grave ? "" : undefined}>
      <Icon name={grave ? "alert" : "info"} size={20} />
      <div><strong>{titolo}</strong><div>{children}</div></div>
    </aside>
  );
}

const SCHEDE: readonly (readonly [Vista | "home" | "cerca", string])[] = [
  ["home", "Panoramica"], ["cerca", "Cerca"], ["affidamenti-ripetuti", "Affidamenti ripetuti"], ["concentrazione", "Concentrazione"],
  ["offerta-unica", "Offerta unica"], ["importi-anomali", "Importi anomali"], ["metodo", "Metodo"],
];
export function Schede({ anno, attiva }: { anno: number; attiva?: Vista | "home" | "cerca" }) {
  return (
    <nav className={`tab-bar ${s.schede}`} aria-label="Sezioni di DVNS Appalti">
      {SCHEDE.map(([k, nome]) => (
        <Vai key={k} href={k === "home" ? percorso(anno) : k === "cerca" ? hrefRicerca({ anno }) : percorso(anno, k)} aria-current={k === attiva ? "page" : undefined}>{nome}</Vai>
      ))}
      <SchedaInVista />
    </nav>
  );
}

export function SceltaAnno({ anno, vista }: { anno: number; vista?: Vista }) {
  const anni = anniDisponibili();
  return (
    <nav className={s.anni} aria-label="Anno dei contratti">
      <span>Anno</span>
      <span className="segmented">{anni.map((a) => <Vai key={a} href={percorso(a, vista)} aria-current={a === anno ? "page" : undefined}>{a}</Vai>)}</span>
    </nav>
  );
}

export function Testata({ anno, vista, titolo, children }: { anno: number; vista: Vista; titolo: string; children: ReactNode }) {
  return (
    <>
      <Schede anno={anno} attiva={vista} />
      <header className={s.testata}>
        <div className="page-intro"><h1>{titolo}</h1><p>{children}</p></div>
        <SceltaAnno anno={anno} vista={vista} />
      </header>
    </>
  );
}

export function CercaBox({ anno = ANNO_PREDEFINITO, id = "appalti-q" }: { anno?: number; id?: string }) {
  return (
    <form className={s.cerca} action="/appalti/cerca" method="get" role="search" aria-label="Cerca negli appalti">
      <label htmlFor={id} className="sr-only">Cerca un contratto, un&apos;impresa, un ente o un codice CIG</label>
      <Icon name="search" size={22} />
      <input id={id} name="q" type="search" maxLength={80} autoComplete="off" enterKeyHint="search" placeholder="Contratto, impresa, ente o CIG" />
      {anno !== ANNO_PREDEFINITO ? <input type="hidden" name="anno" value={anno} /> : null}
      <button type="submit" className="btn btn-primary">Cerca</button>
    </form>
  );
}

export function Pagine({ n, altre, href, label }: { n: number; altre: boolean; href: (n: number) => string; label: string }) {
  if (n <= 1 && !altre) return null;
  return (
    <nav className={s.pagine} aria-label={label}>
      {n > 1 ? <Vai className="btn btn-secondary" rel="prev" href={href(n - 1)}><Icon name="chevron-left" size={16} />Indietro</Vai> : <span />}
      <span>Pagina {intero(n)}</span>
      {altre ? <Vai className="btn btn-secondary" rel="next" href={href(n + 1)}>Avanti<Icon name="chevron-right" size={16} /></Vai> : <span />}
    </nav>
  );
}

export function Fonte({ q, children }: { q: Quadro; children?: ReactNode }) {
  return (
    <footer className={s.fonte}>
      {children ? <p>{children}</p> : null}
      <p>
        Importi aggiudicati dichiarati dagli enti, non pagamenti. Fonte: <a href={FONTI[0].url} target="_blank" rel="noreferrer">ANAC, Banca dati nazionale dei contratti pubblici</a>,
        licenza <a href={FONTI[0].licenzaUrl} target="_blank" rel="noreferrer">CC BY-SA 4.0</a>, rielaborati da DVNS e condivisi con la stessa licenza.
        Aggiudicazioni al {dataLunga(q.provenance.aggiudicazioniAl)}, vincitori al {dataLunga(q.provenance.vincitoriAl)}. <Vai href={percorso(q.anno, "metodo")}>Metodo e fonti</Vai>
      </p>
    </footer>
  );
}

export function Forum(r: RiferimentoForum) {
  const href = linkForum(r);
  if (!href) return null;
  return (
    <aside className={s.forum} aria-label="Discussione sul forum">
      <Icon name="chat" size={24} />
      <div>
        <strong>Hai domande o conosci questi dati?</strong>
        <p>Sul forum si confrontano letture e documenti. Porta fonti verificabili e lascia spazio alle spiegazioni: un numero insolito non è un&apos;accusa.</p>
      </div>
      <a className="btn btn-secondary" href={href} rel="nofollow">Discutine sul forum</a>
    </aside>
  );
}

export function NonDisponibile({ titolo, href }: { titolo: string; href: string }) {
  return (
    <main className="shell page">
      <header className="page-intro"><h1>{titolo}</h1></header>
      <DataUnavailableNotice title="Dati non disponibili in questo momento" action={{ href: "/appalti/procedure", label: "Vai al quadro delle procedure" }} retry={{ href, label: "Riprova" }}>
        Non riusciamo a leggere i contratti pubblici. Riprova tra qualche minuto.
      </DataUnavailableNotice>
    </main>
  );
}

export function Pagina({ children }: { children: ReactNode }) {
  return <main className={`shell ${s.pagina}`}>{children}</main>;
}
