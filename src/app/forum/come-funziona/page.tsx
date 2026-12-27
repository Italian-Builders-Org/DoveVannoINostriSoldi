import type { Metadata } from "next";
import { readAccess } from "@/lib/os/session";
import { PUBLIC_SITE_URL } from "@/lib/site";
import s from "../forum.module.css";

export const metadata: Metadata = { title: "Come funziona" };

const QUESTIONS = [
  ["Cos'è una issue?", "Una cosa da fare, scritta su GitHub, il sito dove chi programma lavora al progetto. Per partecipare qui GitHub non ti serve."],
  ["Chi la apre?", "La chiede un iscritto dal menu della discussione e una persona la approva. La apre l'account di DVNS Forum, con il nome di chi ha scritto e il link alla discussione."],
  ["Posso cancellare quello che ho scritto?", "Sì. Se era su GitHub, sparisce anche da lì. Puoi cancellare anche tutto l'account."],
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
        <li><strong>Proponi una discussione.</strong> Quando viene approvata la vedono tutti.</li>
        <li><strong>Chiedi una issue.</strong> Se dalla discussione esce qualcosa da fare, può passare su GitHub.</li>
      </ol>
      <p>Le issue aperte su GitHub compaiono qui da sole, con i commenti.</p>
      <h2>Domande</h2>
      <div>{QUESTIONS.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div>
      <p className={s.mute}>DVNS Forum nasce da <a href={PUBLIC_SITE_URL}>Dove vanno i nostri soldi</a>. È indipendente da partiti ed enti pubblici e non ti chiederà mai soldi, password o documenti.</p>
    </div>
  );
}
