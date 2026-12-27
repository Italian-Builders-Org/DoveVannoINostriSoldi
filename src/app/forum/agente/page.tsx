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
      <div className={s.stackTight}>
        <h1>Assistente AI</h1>
        <p>Puoi collegare il forum a un assistente come Claude o ChatGPT. L&apos;assistente legge le discussioni e prepara le bozze. Solo tu puoi pubblicarle.</p>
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
      <section className={s.stackTight}>
        <h2>{agents.length > 0 ? "Collega un altro assistente" : "Come si collega Claude"}</h2>
        <ol className={s.steps}>
          <li>Copia questo indirizzo.<CopyAddress value={address} what="indirizzo" /></li>
          <li>Apri i <a href="https://claude.ai/customize/connectors" target="_blank" rel="noopener noreferrer">connettori di Claude<span className={s.hidden}> (nuova scheda)</span></a> e aggiungi un connettore personalizzato.</li>
          <li>Incolla l&apos;indirizzo e conferma.</li>
          <li>Quando si apre il forum, tocca <strong>Collega</strong>.</li>
        </ol>
        <p>Poi prova a chiedere a Claude: «Di cosa si parla nel forum?»</p>
        <div>
          <details>
            <summary>Usi ChatGPT?</summary>
            <div className={s.stackTight}>
              <p>Apri le impostazioni di ChatGPT dal computer. In <strong>App</strong>, attiva la modalità sviluppatore nelle impostazioni avanzate. Poi crea un&apos;app con lo stesso indirizzo.</p>
              <p>Non tutti gli abbonamenti lo permettono.</p>
            </div>
          </details>
          <details>
            <summary>Per chi programma</summary>
            <div className={s.stackTight}>
              <p>In Cursor, aggiungi un server MCP con lo stesso indirizzo. Con Claude Code, esegui questo comando nel terminale e poi apri <code>/mcp</code> per accedere.</p>
              <CopyAddress value={`claude mcp add --transport http dvns-forum ${address}`} what="comando per Claude Code" />
            </div>
          </details>
        </div>
      </section>
    </div>
  );
}
