"use client";

import { useState } from "react";
import { TOPIC_COLORS, TOPIC_ICONS } from "@/lib/os/icons";
import { TOPIC_GROUPS, type TopicEntry, type TopicGroup } from "@/lib/os/model";
import { creaArgomento, eliminaArgomento } from "../azioni";
import { ErrorText, Field, Icon, Tile, TopicNames, useOsForm } from "../interazioni";
import s from "../forum.module.css";

const ICONS = Object.entries(TOPIC_ICONS);
const COLORS = Object.entries(TOPIC_COLORS);

export function TopicForm() {
  const [round, setRound] = useState(0);
  const [outcome, setOutcome] = useState("");
  return <>
    <p className={outcome ? s.box : s.hidden} role="status">{outcome}</p>
    <TopicFields key={round} onDone={(text) => { setOutcome(text); setRound((value) => value + 1); }} />
  </>;
}

function TopicFields({ onDone }: { onDone: (text: string) => void }) {
  const { state, pending, form } = useOsForm(async (previous, data) => {
    const reply = await creaArgomento(previous, data);
    if (reply.done) onDone(reply.done);
    return reply;
  });
  // Neither is taken by the topics the forum starts with, so a new one stands out.
  const [icon, setIcon] = useState("casa");
  const [color, setColor] = useState("#d9c3a5");
  const [group, setGroup] = useState<TopicGroup>("argomento");
  return (
    <form {...form} className={s.form}>
      <input type="hidden" name="icona" value={icon} />
      <input type="hidden" name="colore" value={color} />
      <input type="hidden" name="gruppo" value={group} />
      <Field name="nome" label="Nuova voce" max={30} state={state} />
      <Field name="descrizione" label="Descrizione" hint="Facoltativa. Compare quando si sceglie." max={120} state={state} />
      <div className={s.tabs} role="group" aria-label="Gruppo">
        {(Object.keys(TOPIC_GROUPS) as TopicGroup[]).map((value) => <button key={value} type="button" aria-pressed={group === value} onClick={() => setGroup(value)}>{TOPIC_GROUPS[value]}</button>)}
      </div>
      <div className={s.swatches} role="group" aria-label="Icona">
        {ICONS.map(([id, name]) => <button key={id} type="button" title={name} aria-label={name} aria-pressed={icon === id} onClick={() => setIcon(id)}><Tile icon={id} color={color} group={group} /></button>)}
      </div>
      <div className={s.swatches} role="group" aria-label="Colore">
        {COLORS.map(([value, name]) => <button key={value} type="button" title={name} aria-label={name} aria-pressed={color === value} onClick={() => setColor(value)}><span style={{ background: value }} /></button>)}
      </div>
      <ErrorText state={state} />
      <div><button className={s.button} disabled={pending}>Crea</button></div>
    </form>
  );
}

export function TopicRow({ topic }: { topic: TopicEntry }) {
  const { state, pending, form } = useOsForm(eliminaArgomento);
  return (
    <li className={s.rowPlain}>
      <form {...form} className={s.between}>
        <input type="hidden" name="id" value={topic.id} />
        <TopicNames ids={[topic.id]} />
        <button className={s.plain} disabled={pending} aria-label={`Elimina ${topic.nome}`}><Icon sign="trash" />Elimina</button>
      </form>
      <ErrorText state={state} />
    </li>
  );
}
