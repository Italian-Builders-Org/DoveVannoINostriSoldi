import type { Metadata } from "next";
import Link from "next/link";
import { readAccess } from "@/lib/os/session";
import s from "../os.module.css";

export const metadata: Metadata = { title: "Come funziona" };

const QUESTIONS = [
  ["Cos'è GitHub? Mi serve?", "È il sito dove chi programma lavora insieme al progetto. Non ti serve: puoi fare tutto da qui."],
  ["Con che nome esco su GitHub?", "Se colleghi il tuo account GitHub, con il tuo. Altrimenti il testo lo pubblica un account di chi gestisce DVNS OS, con scritto il tuo nome e che arriva da qui."],
  ["Posso mettere immagini?", "Sì, nelle discussioni e nei commenti. Si vedono anche su GitHub. La posizione e gli altri dati nascosti nella foto li togliamo."],
  ["Cosa sono i punti nel profilo?", "La somma dei voti che hai ricevuto. Non danno poteri o privilegi."],
  ["Anche i voti vanno su GitHub?", "No, i voti restano qui."],
  ["Posso cancellare quello che ho scritto?", "Sì. Sparisce da qui e anche da GitHub. Dal profilo puoi cancellare tutto l'account."],
  ["Chi può riusare quello che scrivo?", "Chiunque, se dice da dove viene. È una licenza che si chiama CC BY 4.0."],
] as const;

export default async function HowItWorksPage() {
  const { viewer } = await readAccess();
  return (
    <div className={s.page}>
      <h1>Come funziona</h1>
      <p className={s.lead}>DVNS OS è un forum per discutere di come migliorare i servizi pubblici. Chi vuole lavorarci lo fa su GitHub, e i due posti restano collegati.</p>
      <ol>
        <li><strong>Ti iscrivi.</strong> Una persona legge la richiesta e ti fa entrare.</li>
        <li><strong>Voti e commenti.</strong> Le discussioni più votate salgono in alto. Puoi rispondere anche ai singoli commenti.</li>
        <li><strong>Proponi una discussione.</strong> Gli iscritti la vedono subito, ma prima di diventare pubblica deve essere approvata.</li>
        <li><strong>Va su GitHub.</strong> Dopo l&apos;approvazione si apre una issue, cioè una pagina di lavoro pubblica.</li>
      </ol>
      <h2>E se nasce su GitHub?</h2>
      <p>Quando qualcuno apre una issue nel progetto, qui compare subito la discussione, senza approvazione.</p>
      <h2>Regole</h2>
      <ul>
        <li>Si parla di servizi, dati e tecnologia. Niente propaganda per partiti o candidati.</li>
        <li>Puoi non essere d&apos;accordo, senza insultare.</li>
        <li>Se citi un dato, metti il link alla fonte.</li>
        <li>Non pubblicare dati personali di altre persone.</li>
      </ul>
      <p>Se qualcosa non rispetta le regole, usa «Segnala». Decide una persona, e la decisione ha sempre un motivo scritto.</p>
      <h2>Domande</h2>
      <div>{QUESTIONS.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div>
      {!viewer && <div><Link className={s.button} href="/os/iscriviti">Iscriviti</Link></div>}
    </div>
  );
}
