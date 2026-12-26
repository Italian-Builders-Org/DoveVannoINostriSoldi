import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { plainText } from "@/lib/os/github-text";
import { gitHubReady } from "@/lib/os/github";
import { discussionPath, FEEDBACK_KINDS, plural, REPORT_REASONS, timeAgo } from "@/lib/os/model";
import { readAccess } from "@/lib/os/session";
import { store } from "@/lib/os/store";
import { decidiDiscussione, decidiIscrizione, decidiSegnalazione } from "../azioni";
import { Markdown } from "../markdown";
import { DecisionForm, Decisions, GitHubTools } from "../moduli";
import { Figure, TopicName } from "../pezzi";
import s from "../os.module.css";

export const metadata: Metadata = { title: "Amministrazione" };

export default async function AdministrationPage() {
  const { session, viewer } = await readAccess();
  if (viewer?.stato !== "attivo" || viewer.ruolo !== "admin") notFound();
  const desk = await store.desk(session);
  const now = new Date().getTime();
  const waiting = desk.discussioni.length + desk.iscrizioni.length + desk.segnalazioni.length;
  return (
    <div className={s.stackWide}>
      <h1>{waiting ? "Da decidere" : "Niente da decidere"}</h1>
      <Decisions>

      {desk.discussioni.length > 0 && <section className={s.stack} aria-labelledby="discussioni">
        <h2 id="discussioni">Discussioni</h2>
        {desk.discussioni.map((item) => {
          const opener = item.mia || item.collegato ? item.autore?.nome : viewer.github ?? "L'account di DVNS OS";
          return (
            <article key={item.id} className={s.case}>
              <div className={s.issue}>
                <p><strong>{opener}</strong> aprirà questa issue su GitHub</p>
                <div className={s.stackTight}>
                  <TopicName topic={item.argomento} />
                  <h3>{item.titolo}</h3>
                  <div className={s.prose}><Markdown source={item.testo} /></div>
                  <Figure picture={item.immagine} />
                  <p className={s.mute}>{item.collegato ? "Aperta da DVNS OS" : `Proposta da ${item.autore?.nome} su DVNS OS`}, {timeAgo(item.creata, now)}</p>
                </div>
              </div>
              <DecisionForm action={decidiDiscussione} hidden={{ id: item.id }} yes="Approva e apri su GitHub" no="Non approvare" hint="Se non la approvi, lo legge chi l'ha scritta." />
            </article>
          );
        })}
      </section>}

      {desk.iscrizioni.length > 0 && <section className={s.stack} aria-labelledby="iscrizioni">
        <h2 id="iscrizioni">Iscrizioni</h2>
        {desk.iscrizioni.map((person) => (
          <article key={person.id} className={s.case}>
            <div className={s.stackTight}><h3>{person.nome}</h3><p>{person.motivo}</p><p className={s.mute}>Email confermata, {timeAgo(person.creato, now)}</p></div>
            <DecisionForm action={decidiIscrizione} hidden={{ id: person.id }} yes="Accetta" no="Rifiuta" hint="Resta nel registro delle decisioni." />
          </article>
        ))}
      </section>}

      {desk.segnalazioni.length > 0 && <section className={s.stack} aria-labelledby="segnalazioni">
        <h2 id="segnalazioni">Segnalazioni</h2>
        {desk.segnalazioni.map((report) => (
          <article key={report.id} className={s.case}>
            <div className={s.stackTight}>
              <h3>{report.motivi.map((why) => REPORT_REASONS[why]).join(", ")}</h3>
              <p>{plainText(report.testo ?? "").slice(0, 400)}</p>
              <p className={s.mute}>{report.tipo === "commento" ? "Commento" : "Discussione"} di {report.autore ?? "un account eliminato"}, {plural(Number(report.quante), "segnalazione", "segnalazioni")}</p>
              <Link href={discussionPath(report.discussione, report.tipo === "commento" ? report.oggetto : undefined)}>Leggi nella discussione</Link>
            </div>
            <DecisionForm action={decidiSegnalazione} hidden={{ segnalazione: report.id, tipo: report.tipo, id: report.oggetto }} yes="Togli dal forum" no="Lascia dov'è" hint="Resta nel registro delle decisioni." />
          </article>
        ))}
      </section>}
      </Decisions>

      <section className={s.stack} aria-labelledby="github">
        <h2 id="github">GitHub</h2>
        {!gitHubReady() ? <p>Il collegamento non è ancora configurato. Le discussioni approvate restano in attesa e partono quando lo è.</p> : <>
          <p>{desk.inCoda ? `${plural(Number(desk.inCoda), "testo aspetta", "testi aspettano")} di arrivare su GitHub.` : "Tutto quello che è approvato è arrivato su GitHub."}</p>
          {desk.errori.map((why) => <p key={why} className={s.error}>{why}</p>)}
          {!viewer.github && <p>Collega il tuo account dal <Link href="/os/profilo">profilo</Link>: così le issue di chi non ha GitHub si aprono a tuo nome.</p>}
          <GitHubTools />
        </>}
      </section>

      {desk.feedback.length > 0 && <section className={s.stackTight} aria-labelledby="feedback">
        <h2 id="feedback">Ultimi feedback</h2>
        <ul className={s.list}>{desk.feedback.map((entry) => (
          <li key={entry.id} className={`${s.rowPlain} ${s.stackTight}`}><strong>{FEEDBACK_KINDS[entry.tipo]}</strong><p>{entry.testo}</p><p className={`${s.small} ${s.mute}`}>{entry.nome ?? "Senza account"}, {timeAgo(entry.creato, now)}</p></li>
        ))}</ul>
      </section>}

      {desk.registro.length > 0 && <section className={s.stackTight} aria-labelledby="registro">
        <h2 id="registro">Già deciso</h2>
        <ul className={s.list}>{desk.registro.map((entry) => (
          <li key={entry.id} className={s.rowPlain}><strong>{entry.azione}: {entry.oggetto}</strong><p className={s.mute}>{entry.motivo}. {entry.chi}, {timeAgo(entry.quando, now)}</p></li>
        ))}</ul>
      </section>}
    </div>
  );
}
