import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { plainText } from "@/lib/os/github-text";
import { gitHubReady } from "@/lib/os/github";
import { discussionPath, linkText, plural, REPORT_REASONS, timeAgo } from "@/lib/os/model";
import { readAccess } from "@/lib/os/session";
import { topicList } from "@/lib/os/public";
import { store } from "@/lib/os/store";
import { decidiDiscussione, decidiIscrizione, decidiIssue, decidiSegnalazione } from "../azioni";
import { Markdown } from "../markdown";
import { DecisionForm, Decisions, GitHubTools } from "../moduli";
import { Figure, Meta } from "../pezzi";
import { TopicNames } from "../interazioni";
import s from "../forum.module.css";
import { TopicForm, TopicRow } from "./argomenti";

export const metadata: Metadata = { title: "Amministrazione" };

export default async function AdministrationPage() {
  const { session, viewer } = await readAccess();
  if (viewer?.stato !== "attivo" || viewer.ruolo !== "admin") notFound();
  const [desk, topics] = await Promise.all([store.desk(session), topicList()]);
  const now = new Date().getTime();
  const waiting = desk.discussioni.length + desk.issue.length + desk.iscrizioni.length + desk.segnalazioni.length;
  return (
    <div className={s.stackWide}>
      <h1>{waiting ? "Da decidere" : "Niente da decidere"}</h1>
      <Decisions>

      {desk.discussioni.length > 0 && <section className={s.stack} aria-labelledby="discussioni">
        <h2 id="discussioni">Discussioni</h2>
        {desk.discussioni.map((item) => (
          <article key={item.id} className={s.case}>
            <div className={s.stackTight}>
              <TopicNames ids={item.argomenti} />
              <Meta item={item} now={now} />
              <h3>{item.titolo}</h3>
              <div className={s.prose}><Markdown source={item.testo} /></div>
              <Figure picture={item.immagine} />
            </div>
            <DecisionForm action={decidiDiscussione} hidden={{ id: item.id }} yes="Approva" no="Non approvare" hint="Se non la approvi, l'autore leggerà il motivo." />
          </article>
        ))}
      </section>}

      {desk.issue.length > 0 && <section className={s.stack} aria-labelledby="issue">
        <h2 id="issue">Issue da aprire su GitHub</h2>
        {desk.issue.map((item) => (
          <article key={item.id} className={s.case}>
            <div className={s.stackTight}>
              <h3><Link href={discussionPath(item.id)}>{item.titolo}</Link></h3>
              <p>{item.cosa}</p>
              <p className={s.mute}>Chiesta da {item.chi ?? "un account eliminato"}, {plural(item.voti, "voto", "voti")}, {plural(item.commenti, "commento", "commenti")}</p>
            </div>
            <DecisionForm action={decidiIssue} hidden={{ id: item.id }} yes="Apri la issue" no="Non aprirla" hint="Se non la apri, chi l'ha chiesta leggerà il motivo." />
          </article>
        ))}
      </section>}

      {desk.iscrizioni.length > 0 && <section className={s.stack} aria-labelledby="iscrizioni">
        <h2 id="iscrizioni">Iscrizioni</h2>
        {desk.iscrizioni.map((person) => (
          <article key={person.id} className={s.case}>
            <div className={s.stackTight}>
              <h3>{person.nome}</h3>
              <p>{person.motivo}</p>
              {person.link && <p className={s.address}><a href={person.link} target="_blank" rel="noopener noreferrer nofollow">{linkText(person.link)}<span className={s.hidden}> (nuova scheda)</span></a></p>}
              <p className={s.mute}>{timeAgo(person.creato, now)}</p>
            </div>
            <DecisionForm action={decidiIscrizione} hidden={{ id: person.id }} yes="Accetta" no="Rifiuta" hint="Lo leggono solo gli amministratori. Se accetti, puoi lasciarlo vuoto." />
          </article>
        ))}
      </section>}

      {desk.segnalazioni.length > 0 && <section className={s.stack} aria-labelledby="segnalazioni">
        <h2 id="segnalazioni">Testi segnalati</h2>
        {desk.segnalazioni.map((report) => (
          <article key={report.id} className={s.case}>
            <div className={s.stackTight}>
              <h3>{report.motivi.map((why) => REPORT_REASONS[why]).join(", ")}</h3>
              <p>{plainText(report.testo ?? "").slice(0, 400)}</p>
              <p className={s.mute}>{report.tipo === "commento" ? "Commento" : "Discussione"} di {report.autore ?? "un account eliminato"}, {plural(Number(report.quante), "segnalazione", "segnalazioni")}</p>
              <Link href={discussionPath(report.discussione, report.tipo === "commento" ? report.oggetto : undefined)}>Leggi nella discussione</Link>
            </div>
            <DecisionForm action={decidiSegnalazione} hidden={{ segnalazione: report.id, tipo: report.tipo, id: report.oggetto }} yes="Togli dal forum" no="Lascia dov'è" />
          </article>
        ))}
      </section>}
      </Decisions>

      <div>
        <details open={!gitHubReady() || desk.errori.length > 0 || Number(desk.inCoda) > 0}>
          <summary>GitHub</summary>
          <div className={s.stack}>
            {!gitHubReady() ? <p>Il collegamento non è ancora configurato. Le issue approvate verranno aperte dopo la configurazione.</p> : <>
              {Number(desk.inCoda) > 0 && <p>{plural(Number(desk.inCoda), "testo", "testi")} da inviare a GitHub.</p>}
              {desk.errori.map((why) => <p key={why} className={s.error}>{why}</p>)}
              <GitHubTools waiting={Number(desk.inCoda) > 0} />
            </>}
          </div>
        </details>
        <details>
          <summary>Categorie e argomenti</summary>
          <div className={s.stack}>
            {topics.some(({ diBase }) => !diBase) && <ul className={s.list}>{topics.filter(({ diBase }) => !diBase).map((topic) => <TopicRow key={topic.id} topic={topic} />)}</ul>}
            <TopicForm />
          </div>
        </details>
        {desk.feedback.length > 0 && <details>
          <summary>Feedback</summary>
          <ul className={s.list}>{desk.feedback.map((entry) => (
            <li key={entry.id} className={s.rowPlain}><p>{entry.testo}</p><p className={`${s.small} ${s.mute}`}>{entry.nome ?? "Senza account"}, {timeAgo(entry.creato, now)}</p></li>
          ))}</ul>
        </details>}
        {desk.registro.length > 0 && <details>
          <summary>Decisioni prese</summary>
          <ul className={s.list}>{desk.registro.map((entry) => (
            <li key={entry.id} className={s.rowPlain}><p>{entry.azione}: {entry.oggetto}</p><p className={`${s.small} ${s.mute}`}>{entry.motivo && `${entry.motivo}. `}{entry.chi}, {timeAgo(entry.quando, now)}</p></li>
          ))}</ul>
        </details>}
      </div>
    </div>
  );
}
