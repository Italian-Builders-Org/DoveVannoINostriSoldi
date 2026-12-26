import type { Metadata } from "next";
import { readAccess } from "@/lib/os/session";
import { PUBLIC_SITE_URL } from "@/lib/site";
import s from "../os.module.css";

export const metadata: Metadata = { title: "Come funziona" };

const QUESTIONS = [
  ["Mi serve GitHub?", "No, puoi fare tutto da qui. GitHub è il sito dove chi programma lavora insieme al progetto."],
  ["Con che nome esco su GitHub?", "Se colleghi il tuo account, con il tuo. Altrimenti pubblica un account di chi gestisce DVNS OS, con scritto il tuo nome."],
  ["Posso cancellare quello che ho scritto?", "Sì, sparisce da qui e da GitHub. Puoi cancellare anche tutto l'account."],
  ["Chi può riusare quello che scrivo?", "Chiunque, se cita la fonte (licenza CC BY 4.0)."],
] as const;

export default async function HowItWorksPage() {
  await readAccess();
  return (
    <div className={s.page}>
      <h1>Come funziona</h1>
      <ol>
        <li><strong>Ti iscrivi.</strong> Una persona legge la richiesta e ti fa entrare.</li>
        <li><strong>Voti e commenti.</strong> Le discussioni più votate salgono in alto.</li>
        <li><strong>Proponi una discussione.</strong> Quando viene approvata diventa pubblica qui e su GitHub.</li>
      </ol>
      <p>Vale anche al contrario: quello che si apre su GitHub compare qui.</p>
      <h2>Regole</h2>
      <ul>
        <li>Niente propaganda per partiti o candidati.</li>
        <li>Niente insulti.</li>
        <li>Niente dati personali di altri.</li>
        <li>Se citi un dato, metti il link alla fonte.</li>
      </ul>
      <h2>Domande</h2>
      <div>{QUESTIONS.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div>
      <p className={s.mute}>DVNS OS nasce da <a href={PUBLIC_SITE_URL}>Dove vanno i nostri soldi</a>. È indipendente da partiti ed enti pubblici e non ti chiederà mai soldi, password o documenti.</p>
    </div>
  );
}
