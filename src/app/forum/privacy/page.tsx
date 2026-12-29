import type { Metadata } from "next";
import { PRIVACY_NOTICE } from "@/lib/os/model";
import { readAccess } from "@/lib/os/session";
import { SUPPORT_EMAIL } from "@/lib/site";
import s from "../forum.module.css";

export const metadata: Metadata = { title: "Privacy" };

/** Approved by the project owner. Each line describes what the code does: change them together, and the date with them. */
export default async function PrivacyPage() {
  await readAccess();
  return (
    <div className={s.page}>
      <h1>Privacy</h1>
      <p className={s.mute}>Aggiornata il {new Intl.DateTimeFormat("it-IT", { dateStyle: "long", timeZone: "UTC" }).format(new Date(PRIVACY_NOTICE))}. Il titolare del trattamento è Domenico Gagliardi, per il progetto DVNS.</p>
      <h2>Cosa raccogliamo</h2>
      <ul>
        <li>Quando ti iscrivi: nome (anche inventato), email, il motivo per cui vuoi partecipare e il link a un tuo profilo pubblico.</li>
        <li>Quando partecipi: discussioni, commenti, immagini, voti, segnalazioni e discussioni salvate.</li>
        <li>Se mandi un feedback: il messaggio e, se vuoi, l&apos;email per risponderti.</li>
        <li>Quando usi il forum: l&apos;indirizzo IP, cioè il numero che identifica la tua connessione. Serve a bloccare chi fa troppi tentativi. Il forum non lo salva nel database, ma può restare per poco tempo nei registri tecnici di Vercel, che ospita il sito.</li>
      </ul>
      <p>Per iscriverti devi avere almeno 14 anni.</p>
      <h2>Perché usiamo questi dati</h2>
      <ul>
        <li>Per farti partecipare al forum, come chiedi quando ti iscrivi (in termini di legge, esecuzione di un contratto).</li>
        <li>Per valutare le richieste, fermare spam e abusi e leggere i feedback (legittimo interesse).</li>
        <li>Per le notifiche sul telefono e l&apos;assistente AI, solo se li attivi tu (consenso). Puoi disattivarli quando vuoi.</li>
      </ul>
      <h2>Chi vede cosa</h2>
      <p>Nome, avatar, profilo, discussioni e commenti sono pubblici. L&apos;email non viene mai mostrata. Il motivo dell&apos;iscrizione e il link li legge solo chi valuta le richieste. Il link compare nel tuo profilo solo se lo scegli tu. I voti si vedono solo come totale.</p>
      <h2>Dove finisce quello che scrivi</h2>
      <p>Quando per una discussione si apre una issue, il testo e i commenti nuovi vengono copiati su GitHub, negli Stati Uniti, dove chiunque può leggerli.</p>
      <p>I dati del forum sono salvati in Irlanda, con Supabase. Il sito funziona con Vercel e le email partono con Resend: entrambi trattano i dati negli Stati Uniti, con le clausole di protezione previste dall&apos;Unione europea.</p>
      <h2>Se colleghi un assistente AI</h2>
      <p>L&apos;assistente legge quello che vedi tu. Il servizio che lo fornisce, per esempio Claude o ChatGPT, riceve quei testi. Puoi scollegarlo dal profilo. Cancelliamo le bozze dopo 30 giorni e i collegamenti non usati dopo 60.</p>
      <h2>Notifiche sul telefono</h2>
      <p>Se le attivi, conserviamo l&apos;indirizzo che il browser assegna al tuo dispositivo. Le notifiche sono cifrate e vengono consegnate da Google, Apple, Mozilla o Microsoft, a seconda del browser. Cancelliamo l&apos;indirizzo se le disattivi, se esci dall&apos;account o se non accedi per 60 giorni.</p>
      <h2>Per quanto tempo</h2>
      <ul>
        <li>Email mai confermate: un giorno.</li>
        <li>Link al tuo profilo pubblico: fino alla decisione sulla richiesta. Se hai scelto di mostrarlo, resta finché non lo togli.</li>
        <li>Iscrizioni non accettate: 30 giorni dopo la decisione.</li>
        <li>Notifiche: 90 giorni. Feedback: un anno.</li>
        <li>Il resto finché non cancelli il testo o l&apos;account.</li>
      </ul>
      <h2>I tuoi diritti</h2>
      <p>Dal profilo puoi cancellare l&apos;account e tutto quello che hai scritto, anche su GitHub. GitHub può conservare una copia nella cronologia delle modifiche. Per vedere, correggere o cancellare i tuoi dati puoi anche scrivere a <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. Puoi presentare reclamo al Garante per la protezione dei dati personali.</p>
      <h2>Cookie</h2>
      <p>Uno solo, per ricordare che sei entrato. Dura 60 giorni. Il tema chiaro o scuro e la scelta sulle notifiche restano salvati solo nel tuo browser. Nessuna pubblicità.</p>
    </div>
  );
}
