import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MCP_PATH } from "@/lib/os/agent-oauth";
import { timeAgo } from "@/lib/os/model";
import { osOrigin } from "@/lib/os/outside";
import { accessPath } from "@/lib/os/access";
import { readAccess } from "@/lib/os/session";
import { store } from "@/lib/os/store";
import s from "../forum.module.css";
import { Crowd } from "../benvenuto";
import { Guide } from "./guida";
import { DisconnectForm, DraftForm } from "./moduli";

export const metadata: Metadata = { title: "Assistente AI" };

export default async function AgentPage() {
  const { session, viewer } = await readAccess();
  if (!viewer) redirect(accessPath("entra", "/forum/agente"));
  if (viewer.stato !== "attivo") redirect("/forum");
  const [agents, drafts] = await Promise.all([store.agents(session), store.drafts(session)]);
  const now = new Date().getTime();
  const address = `${osOrigin()}${MCP_PATH}`;
  return (
    <div className={s.stackWide}>
      <div className={s.welcome}>
        <Crowd squares={11} className={s.crowdRow} />
        <div className={s.stackTight}>
          <h1>Assistente AI</h1>
          <p>Collega Claude, ChatGPT o un altro assistente. Potrà leggere le discussioni e prepararti le bozze.</p>
        </div>
      </div>
      {drafts.length > 0 && <section className={s.stackTight}>
        <h2>Bozze da controllare</h2>
        <ul className={s.list}>{drafts.map((draft) => <DraftForm key={draft.id} draft={draft} />)}</ul>
      </section>}
      {agents.length > 0 && <section className={s.stackTight}>
        <h2>Assistenti collegati</h2>
        <ul className={s.list}>
          {agents.map((agent) => (
            <li key={agent.id} className={s.rowPlain}>
              <div className={s.between}><strong>{agent.nome}</strong><DisconnectForm id={agent.id} name={agent.nome} /></div>
              <p className={`${s.small} ${s.mute}`}>Usato {timeAgo(agent.usato, now)}</p>
            </li>
          ))}
        </ul>
      </section>}
      <Guide address={address} />
    </div>
  );
}
