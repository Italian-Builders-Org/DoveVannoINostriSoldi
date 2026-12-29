import type { Metadata } from "next";
import { readAccess } from "@/lib/os/session";
import { PUBLIC_SITE_URL } from "@/lib/site";
import s from "../forum.module.css";

export const metadata: Metadata = { title: "Come funziona" };

const QUESTIONS = [
  ["Come segnalo una spesa che non mi torna?", "Apri una discussione in «Segnalazioni». Scrivi quale ente, quale spesa e quando, e metti il link al documento pubblico. Racconta i fatti senza accusare nessuno: può esserci una spiegazione."],
  ["E se penso che sia un reato?", "Il forum è pubblico e non è il posto giusto. Rivolgiti a un avvocato o alle forze dell'ordine. Se lavori nell'ente o per l'ente, puoi usare anche i canali riservati, come quello dell'ANAC."],
  ["Cos'è una issue?", "È una cosa da fare, per esempio correggere un dato o aggiungere una pagina. Si scrive su GitHub, il sito usato da chi sviluppa il progetto. Per partecipare al forum non serve un account GitHub."],
  ["Chi la apre?", "Un iscritto la chiede dal menu della discussione e un amministratore la approva. Sulla issue ci sono il nome dell'autore e il link alla discussione."],
  ["Posso cancellare quello che ho scritto?", "Sì. Il testo viene rimosso anche da GitHub. Puoi cancellare anche il tuo account."],
  ["Chi può riusare quello che scrivo?", "Chiunque, se cita la fonte (licenza CC BY 4.0)."],
] as const;

export default async function HowItWorksPage() {
  await readAccess();
  return (
    <div className={s.page}>
      <h1>Come funziona</h1>
      <ol>
        <li><strong>Ti iscrivi.</strong> Un amministratore legge la richiesta e la approva.</li>
        <li><strong>Voti e commenti.</strong> Le discussioni più votate salgono in alto.</li>
        <li><strong>Proponi una discussione.</strong> Può essere una segnalazione, un&apos;inchiesta, un&apos;analisi, uno studio o una riforma. Quando viene approvata, la vedono tutti.</li>
        <li><strong>Chiedi una issue.</strong> È una cosa da fare per migliorare il progetto. Un amministratore la approva e chi sviluppa il sito la vede su GitHub.</li>
      </ol>
      <p>Le nuove issue su GitHub compaiono automaticamente nel forum, con i commenti.</p>
      <h2>Domande</h2>
      <div>{QUESTIONS.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
        <details><summary>Posso usare Claude o ChatGPT?</summary><p>Sì. Possono leggere le discussioni e prepararti le bozze. <a href="/forum/agente">Leggi come collegarli</a>.</p></details>
      </div>
      <p className={s.mute}>DVNS Forum nasce da <a href={PUBLIC_SITE_URL}>Dove vanno i nostri soldi</a>. È indipendente da partiti ed enti pubblici e non ti chiederà mai soldi, password o documenti.</p>
    </div>
  );
}
