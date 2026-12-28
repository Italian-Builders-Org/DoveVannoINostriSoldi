"use client";

import { useMemo, useRef, useState } from "react";
import mapStyles from "@/app/comuni/mappa/mappa.module.css";
import { Icon } from "@/components/icons";
import { normalise } from "@/lib/comuni-map/data";
import { integer, type Station } from "@/lib/ritardi-treni/data";
import styles from "./treni.module.css";

const plainName = (name: string) => normalise(name).replaceAll("-", " ");
const phone = () => window.matchMedia("(max-width: 860px), (pointer: coarse)").matches;
type Choices = Readonly<{ stations: readonly Station[] | null; regionName: (code: string | null) => string }>;

/** One field that finds a station. `among` limits it to some stations, best first, and shows them before anything is written. */
function StationField({ id, label, placeholder, stations, regionName, chosen = "", among, nothing, eager = false, onPick }: Choices & Readonly<{
  id: string; label: string; placeholder: string; chosen?: string; among?: readonly Readonly<{ index: number; trains: number }>[] | null; nothing: string; eager?: boolean; onPick: (index: number) => void;
}>) {
  const [text, setText] = useState(chosen);
  const [at, setAt] = useState(0);
  const [shown, setShown] = useState(false);
  const plain = useMemo(() => stations?.map((item) => plainName(item.name)) ?? [], [stations]);
  const wanted = text === chosen ? "" : plainName(text);
  const trains = useMemo(() => (among ? new Map(among.map((item) => [item.index, item.trains])) : null), [among]);
  const found = useMemo(() => {
    if (wanted.length < 2) return among?.slice(0, 8).map((item) => item.index) ?? [];
    return plain.flatMap((name, index) => { const score = trains && !trains.has(index) ? 9 : name === wanted ? 0 : name.startsWith(wanted) ? 1 : name.includes(` ${wanted}`) ? 2 : name.includes(wanted) ? 3 : 9; return score < 9 ? [{ index, score, length: name.length }] : []; })
      .sort((a, b) => a.score - b.score || (trains ? trains.get(b.index)! - trains.get(a.index)! : a.length - b.length)).slice(0, 8).map(({ index }) => index);
  }, [plain, wanted, among, trains]);
  const field = useRef<HTMLInputElement>(null), visible = shown && (wanted.length >= 2 || found.length > 0);
  const go = (index: number) => { setText(chosen); setShown(false); onPick(index); if (phone()) field.current?.blur(); };
  return (
    <div className={styles.field} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) { setShown(false); setText(chosen); } }}>
      <Icon name="search" size={18} />
      <input ref={field} type="text" role="combobox" value={text} placeholder={placeholder} aria-label={label} autoComplete="off" spellCheck={false} autoFocus={eager}
        aria-expanded={visible} aria-controls={`${id}-esiti`} aria-autocomplete="list" aria-activedescendant={visible && found[at] !== undefined ? `${id}-esito-${found[at]}` : undefined}
        onFocus={(event) => { setShown(true); setAt(0); event.target.select(); }} onChange={(event) => { setText(event.target.value); setAt(0); setShown(true); }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") { event.preventDefault(); setAt(Math.min(found.length - 1, at + 1)); }
          else if (event.key === "ArrowUp") { event.preventDefault(); setAt(Math.max(0, at - 1)); }
          else if (event.key === "Enter" && visible && found[at] !== undefined) { event.preventDefault(); go(found[at]); }
          else if (event.key === "Escape" && visible) { event.stopPropagation(); setShown(false); }
        }} />
      <ul id={`${id}-esiti`} role="listbox" aria-label="Stazioni trovate" hidden={!visible}>
        {found.map((index, i) => <li key={index} id={`${id}-esito-${index}`} role="option" aria-selected={i === at} onMouseDown={(event) => event.preventDefault()} onClick={() => go(index)}><strong>{stations![index]!.name}</strong><small>{trains ? `${integer(trains.get(index)!)} treni` : regionName(stations![index]!.region)}</small></li>)}
        {visible && stations && !found.length ? <li role="option" aria-selected={false} aria-disabled="true"><small>{nothing}</small></li> : null}
      </ul>
    </div>
  );
}

export function StationSearch({ stations, regionName, onPick, onRoute }: Choices & Readonly<{ onPick: (index: number) => void; onRoute: () => void }>) {
  return (
    <div className={`${mapStyles.search} ${styles.search}`}>
      <StationField id="treni" label="Cerca una stazione" placeholder="Cerca una stazione" stations={stations} regionName={regionName} nothing="Nessuna stazione con questo nome" onPick={onPick} />
      <button type="button" className={styles.mode} onClick={onRoute}>Tratta</button>
    </div>
  );
}

export function RouteSearch({ stations, regionName, from, to, destinations, onFrom, onTo, onTurn, onClose }: Choices & Readonly<{
  from: number; to: number; destinations: readonly Readonly<{ index: number; trains: number }>[] | null; onFrom: (index: number) => void; onTo: (index: number) => void; onTurn: () => void; onClose: () => void;
}>) {
  const name = (index: number) => stations?.[index]?.name ?? "";
  return (
    <div className={`${mapStyles.search} ${styles.search} ${styles.route}`} role="group" aria-label="Cerca una tratta">
      <div>
        <StationField key={`da-${from}`} id="treni-da" label="Partenza" placeholder="Da: stazione di partenza" eager={from < 0} chosen={name(from)} stations={stations} regionName={regionName} nothing="Nessuna stazione con questo nome" onPick={onFrom} />
        <StationField key={`a-${from}-${to}`} id="treni-a" label="Arrivo" placeholder={from < 0 ? "A: stazione di arrivo" : "A: scegli la destinazione"} chosen={name(to)} among={from < 0 ? [] : destinations ?? []} stations={stations} regionName={regionName}
          nothing={from < 0 ? "Scegli prima la partenza" : `Nessun treno diretto da ${name(from)}`} onPick={onTo} />
      </div>
      <div className={styles.routeTools}>
        <button type="button" className={styles.mode} aria-label="Chiudi la tratta" onClick={onClose}><Icon name="close" size={18} /></button>
        <button type="button" className={styles.mode} aria-label="Inverti partenza e arrivo" disabled={from < 0 || to < 0} onClick={onTurn}><Icon name="swap" size={18} /></button>
      </div>
    </div>
  );
}
