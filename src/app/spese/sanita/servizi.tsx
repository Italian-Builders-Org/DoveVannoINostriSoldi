import { Colonne } from "@/components/dossier/colonne";
import dossier from "@/components/dossier/dossier.module.css";
import { numero, uno } from "@/components/dossier/formato";
import { Sezione } from "@/components/dossier/parti";
import type { Regione } from "@/lib/sanita";
import type { SanitaServizi } from "@/lib/sanita-servizi";

import { CercaOspedali } from "./cerca-ospedali";
import styles from "./sanita.module.css";

const ultimo = <T,>(serie: readonly T[]): T => serie[serie.length - 1];
const variazione = (s: readonly number[]) => { const v = (100 * ultimo(s)) / s[0] - 100; return `${v < 0 ? "−" : "+"}${uno(Math.abs(v))}%`; };

const SPIEGA: Readonly<Record<string, string>> = {
  femore: "Pazienti operati entro due giorni dall'arrivo in ospedale. Una percentuale più alta è migliore.",
  cesarei: "Cesarei fra le donne che non ne avevano mai avuto uno. Una percentuale più bassa è migliore.",
  infarto: "Morti nei 30 giorni dopo il ricovero per infarto. Una percentuale più bassa è migliore.",
  ictus: "Morti nei 30 giorni dopo il ricovero per ictus ischemico. Una percentuale più bassa è migliore.",
  angioplastica: "Infarti STEMI operati entro 90 minuti dall'arrivo, fra quelli operati entro 12 ore. Una percentuale più alta è migliore.",
};

/** Horizontal bars for the 21 territories and Italy, from the highest value. */
function Barre({ righe, etichetta }: Readonly<{ righe: readonly Readonly<{ id: string; nome: string; valore: number; testo: string; nota?: string }>[]; etichetta: string }>) {
  const massimo = Math.max(...righe.map((r) => r.valore));
  return (
    <ol className={`${styles.paesi} ${styles.barreRegioni}`} aria-label={etichetta}>
      {[...righe].sort((a, b) => b.valore - a.valore).map((r) => (
        <li key={r.id} data-paese={r.id}><span>{r.nome}</span><i aria-hidden="true"><b style={{ width: `${(100 * r.valore) / massimo}%` }} /></i><strong>{r.testo}</strong>{r.nota && <small>{r.nota}</small>}</li>
      ))}
    </ol>
  );
}

export function Ospedali({ d, regioni }: Readonly<{ d: SanitaServizi; regioni: readonly Regione[] }>) {
  const [primo, anno] = [d.anni[0], ultimo(d.anni)];
  const indicatore = (id: string) => d.indicatori.find((i) => i.id === id)!;
  const femore = indicatore("femore");
  const nome = (id: string) => regioni.find((r) => r.id === id)!.nome;
  const [minimo, massimo] = [Math.min, Math.max].map((f) => Object.entries(femore.regioni!).find(([, s]) => ultimo(s) === f(...Object.values(femore.regioni!).map(ultimo)))!);
  return (
    <Sezione id="ospedali" titolo="Come curano gli ospedali">
      <p>
        Chi si rompe il femore dovrebbe essere operato entro due giorni. Nel {anno} è successo al {uno(ultimo(femore.italia))}% dei pazienti, contro il {uno(femore.italia[0])}% del {primo}.
        La distanza fra i territori resta ampia: {uno(ultimo(massimo[1]))}% per chi vive a {nome(massimo[0])}, {uno(ultimo(minimo[1]))}% per chi vive in {nome(minimo[0])}.
      </p>
      <ul className={`${dossier.piccoli} ${styles.cinque}`} data-esiti>
        {d.indicatori.map((i) => (
          <li key={i.id}><h4>{i.nome}</h4><p><strong>{uno(ultimo(i.italia))}%</strong><small>{SPIEGA[i.id]}</small></p>
            <Colonne anni={d.anni} valori={i.italia} nome={`${i.nome}, Italia`} formato={(v) => `${uno(v)}%`} /></li>
        ))}
      </ul>
      <div className={`${dossier.due} ${styles.spazio}`}>
        {([["femore", "Femore operato entro 48 ore"], ["cesarei", "Parti con primo cesareo"]] as const).map(([id, titolo]) => {
          const i = indicatore(id);
          const righe = [{ id: "IT", nome: "Italia", serie: i.italia }, ...Object.entries(i.regioni!).map(([k, serie]) => ({ id: k, nome: nome(k), serie }))];
          return (
            <figure key={id} data-esito={id}>
              <figcaption>{titolo}, {anno}</figcaption>
              <p className={dossier.nota}>Per Regione di residenza. A destra, il valore del {primo}.</p>
              <Barre etichetta={`${titolo} per Regione, ${anno}`} righe={righe.map((r) => ({ id: r.id, nome: r.nome, valore: ultimo(r.serie), testo: `${uno(ultimo(r.serie))}%`, nota: `${uno(r.serie[0])}%` }))} />
            </figure>
          );
        })}
      </div>
      <h3>Cerca il tuo ospedale</h3>
      <CercaOspedali totale={d.ospedali.length} voci={d.indicatori.map((i) => ({ id: i.id, nome: i.nome, italia: ultimo(i.italia), unita: i.unita }))} regioni={regioni.map((r) => [r.id, r.nome] as const)} />
      <p className={dossier.nota}>
        Le percentuali di Regioni e ospedali sono corrette per tenere conto dell&apos;età e delle condizioni dei pazienti. Con meno di 50 ricoveri, o di 150 parti, la fonte non calcola il valore.
        Una differenza fra due ospedali può dipendere anche dal caso. Il Programma nazionale esiti precisa di non produrre classifiche, graduatorie o giudizi.
      </p>
    </Sezione>
  );
}

const SOSTANZE = [["OPPIACEI", "Eroina e altri oppiacei"], ["COCAINA", "Cocaina"], ["CANNABINOIDI", "Cannabis"]] as const;

export function Dipendenze({ d, regioni, popolazione }: Readonly<{ d: SanitaServizi; regioni: readonly Regione[]; popolazione: number }>) {
  const { totale, nuovi, servizi, sostanze, regioni: persone } = d.dipendenze;
  const [primo, anno] = [d.anni[0], ultimo(d.anni)];
  const altre = totale.map((n, i) => n - SOSTANZE.reduce((t, [k]) => t + sostanze[k][i], 0));
  const voci = [...SOSTANZE.map(([k, nome]) => ({ nome, serie: sostanze[k] })), { nome: "Altre sostanze", serie: altre }];
  const ogni = (n: number, abitanti: number) => (100_000 * n) / abitanti;
  const righe = [
    { id: "IT", nome: "Italia", valore: ogni(ultimo(totale), popolazione) },
    ...regioni.map((r) => ({ id: r.id, nome: r.nome, valore: ogni(ultimo(persone[r.id]), ultimo(r.popolazione)) })),
  ];
  return (
    <Sezione id="dipendenze" titolo="Chi è seguito per una dipendenza">
      <p>
        Nel {anno} i servizi pubblici hanno seguito {numero(ultimo(totale))} persone con una dipendenza da sostanze, {numero(ultimo(nuovi))} per la prima volta.
        Dal {primo} chi è seguito per la cocaina è aumentato del {uno((100 * ultimo(sostanze.COCAINA)) / sostanze.COCAINA[0] - 100)}%.
      </p>
      <div className={dossier.due}>
        <figure data-seguiti>
          <figcaption>Persone seguite, {anno}</figcaption>
          <p className={dossier.cifra}>{numero(ultimo(totale))}</p>
          <Colonne anni={d.anni} valori={totale} nome="Persone seguite dai servizi per le dipendenze" formato={numero} />
          <p className={dossier.nota}>Il numero dipende anche da quanti servizi inviano i dati: erano {servizi[0]} nel {primo} e {ultimo(servizi)} nel {anno}.</p>
        </figure>
        <figure data-sostanze>
          <figcaption>Sostanza principale, {anno}</figcaption>
          <ol className={dossier.barre}>{voci.map((v) => <li key={v.nome}><span>{v.nome}</span><strong>{numero(ultimo(v.serie))}</strong><i aria-hidden="true"><b style={{ width: `${(100 * ultimo(v.serie)) / ultimo(voci[0].serie)}%` }} /></i><small>{uno((100 * ultimo(v.serie)) / ultimo(totale))}% del totale, {variazione(v.serie)} rispetto al {primo}</small></li>)}</ol>
        </figure>
      </div>
      <h3>Persone seguite ogni 100 mila abitanti, {anno}</h3>
      <Barre etichetta={`Persone seguite ogni 100 mila abitanti, ${anno}`} righe={righe.map((r) => ({ ...r, testo: numero(r.valore) }))} />
      <p className={dossier.nota}>Regione in cui si trova il servizio. Un valore alto può indicare più bisogno oppure servizi che raggiungono più persone.</p>
    </Sezione>
  );
}
