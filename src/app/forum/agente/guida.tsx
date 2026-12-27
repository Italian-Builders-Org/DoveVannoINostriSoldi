import { BrandIcon } from "@/components/brand-icons";
import { CHATGPT_PLUGIN_URL, CLAUDE_PLUGIN_URL, PUBLIC_MCP_ENDPOINT } from "@/lib/site";
import s from "../forum.module.css";
import { Icon, Tile } from "../interazioni";
import { CopyAddress } from "./moduli";

/** Documented by Claude: it opens the form already filled in, and the person confirms. */
const claudeLink = (address: string) =>
  `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${encodeURIComponent("DVNS Forum")}&connectorUrl=${encodeURIComponent(address)}`;

/** For assistants that can change their own settings; the others answer with their own steps. */
const message = (address: string) => `Aggiungi tu, nella tua configurazione, questi due server MCP remoti (HTTP):
dvns-forum: ${address}
dvns: ${PUBLIC_MCP_ENDPOINT}
Usa il terminale, se puoi. Poi fammi accedere a dvns-forum dal browser. L'altro non chiede l'accesso.
Se non puoi farlo tu, spiegami i passaggi.`;

const NewTab = () => <span className={s.hidden}> (nuova scheda)</span>;

/**
 * How to give the forum to an AI assistant. The forum lets in only the assistants of `destination()`
 * in src/lib/os/agent-oauth.ts. The help pages behind these steps are listed in docs/DVNS_FORUM.md.
 */
export function Guide({ address }: { address: string }) {
  return (
    <>
      <section className={s.way}>
        <h2><span className={s.brand} style={{ background: "#ffa596" }}><BrandIcon name="claude" size={26} /></span>Claude</h2>
        <ol className={s.path}>
          <li><a className={s.button} href={claudeLink(address)} target="_blank" rel="noopener noreferrer">Apri Claude<NewTab /></a><p>Si apre la pagina dei connettori di Claude. Nome e indirizzo del forum sono già scritti.</p></li>
          <li>Premi <strong>Continua</strong> e poi <strong>Aggiungi</strong>.</li>
          <li>Premi <strong>Connetti</strong>. Claude ti riporta sul forum: qui premi <strong>Collega</strong>.</li>
        </ol>
      </section>
      <section className={s.way}>
        <h2><span className={s.brand} style={{ background: "#a5dd8c" }}><BrandIcon name="chatgpt" size={26} /></span>ChatGPT</h2>
        <ol className={s.path}>
          <li>Copia questo indirizzo.<CopyAddress value={address} what="indirizzo" /></li>
          <li>Dal computer apri <a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">ChatGPT<NewTab /></a> e vai in <strong>Plugin</strong>.</li>
          <li>Premi <strong>+</strong>, poi <strong>Add custom MCP server</strong>, e incolla l&apos;indirizzo.</li>
          <li>Conferma. ChatGPT ti riporta sul forum: qui premi <strong>Collega</strong>.</li>
        </ol>
        <p className={s.mute}>Se non trovi <strong>Add custom MCP server</strong>, il tuo abbonamento non lo prevede.</p>
      </section>
      <section className={s.way}>
        <h2><Tile icon="ai" color="#cbb6f7" />Un altro assistente</h2>
        <p>Copia questo messaggio e incollalo nella chat. L&apos;assistente aggiunge il forum e ti chiede di entrare.</p>
        <CopyAddress value={message(address)} what="messaggio" block />
        <p className={s.mute}>Funziona con Claude Code, Codex e Cursor. Gemini per ora non può entrare nel forum.</p>
      </section>
      <section className={s.way}>
        <h2><span className={s.brand} style={{ background: "#8ecbff" }}><Icon sign="comment" /></span>Prova a chiedere</h2>
        <ul className={s.talk}>
          <li>Di cosa si parla nel forum?</li>
          <li>Riassumi la discussione più votata.</li>
          <li>Prepara un commento.</li>
          <li><Tile icon="ai" color="#cbb6f7" /><span>La bozza è pronta. Rileggila e pubblicala da questa pagina.</span></li>
        </ul>
      </section>
      <section className={s.way}>
        <h2><Tile icon="soldi" color="#ffd166" />Aggiungi anche i dati</h2>
        <p>Con DVNS l&apos;assistente risponde anche sui soldi pubblici.</p>
        <p className={s.buttons}>
          <a className={`${s.button} ${s.quiet}`} href={CLAUDE_PLUGIN_URL} target="_blank" rel="noopener noreferrer">DVNS su Claude<NewTab /></a>
          <a className={`${s.button} ${s.quiet}`} href={CHATGPT_PLUGIN_URL} target="_blank" rel="noopener noreferrer">DVNS su ChatGPT<NewTab /></a>
        </p>
      </section>
    </>
  );
}
