import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MCP_PATH } from "@/lib/os/agent-oauth";
import { timeAgo } from "@/lib/os/model";
import { osOrigin } from "@/lib/os/outside";
import { accessPath } from "@/lib/os/access";
import { readAccess } from "@/lib/os/session";
import { store } from "@/lib/os/store";
import s from "../forum.module.css";
import { CopyAddress, DisconnectForm, DraftForm } from "./moduli";

export const metadata: Metadata = { title: "Il tuo agente" };

export default async function AgentPage() {
  const { session, viewer } = await readAccess();
  if (!viewer) redirect(accessPath("entra", "/forum/agente"));
  if (viewer.stato !== "attivo") redirect("/forum");
  const [agents, drafts] = await Promise.all([store.agents(session), store.drafts(session)]);
  const now = new Date().getTime();
  return (
    <div className={s.stackWide}>
      <h1>Il tuo agente</h1>
      {drafts.length > 0 && <section className={s.stackTight}>
        <h2>Bozze da rileggere</h2>
        <ul className={s.list}>{drafts.map((draft) => <DraftForm key={draft.id} draft={draft} />)}</ul>
      </section>}
      {agents.length > 0 && <section className={s.stackTight}>
        <h2>Collegati</h2>
        <ul className={s.list}>
          {agents.map((agent) => (
            <li key={agent.id} className={s.rowPlain}>
              <div className={s.between}><strong>{agent.nome}</strong><DisconnectForm id={agent.id} name={agent.nome} /></div>
              <p className={`${s.small} ${s.mute}`}>Usato {timeAgo(agent.usato, now)}</p>
            </li>
          ))}
        </ul>
      </section>}
      <section className={s.stackTight}>
        <h2>{agents.length > 0 ? "Collegane un altro" : "Collegalo"}</h2>
        <p>In Claude, ChatGPT o Cursor aggiungi un connettore MCP con questo indirizzo.</p>
        <CopyAddress value={`${osOrigin()}${MCP_PATH}`} what="indirizzo" />
        <p>Con Claude Code scrivi questo nel terminale, poi apri <code>/mcp</code> per entrare.</p>
        <CopyAddress value={`claude mcp add --transport http dvns-forum ${osOrigin()}${MCP_PATH}`} what="comando per Claude Code" />
        <p>Legge quello che vedi tu e prepara bozze. Le pubblichi tu, da qui.</p>
      </section>
    </div>
  );
}
