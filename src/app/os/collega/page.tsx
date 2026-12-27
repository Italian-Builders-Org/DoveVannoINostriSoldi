import type { Metadata } from "next";
import Link from "next/link";
import { readAuthorization } from "@/lib/os/agent-oauth";
import { osSecret } from "@/lib/os/github";
import { osOrigin } from "@/lib/os/outside";
import { readAccess } from "@/lib/os/session";
import { ConsentForm } from "../agente/moduli";
import { SignInForm } from "../moduli";
import s from "../os.module.css";

export const metadata: Metadata = { title: "Collega un agente", referrer: "no-referrer" };

/** Where an agent sends its member to ask for access (OAuth authorization endpoint). */
export default async function ConnectPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { viewer } = await readAccess();
  const query = new URLSearchParams(Object.entries(await searchParams).flatMap(([key, value]) => [value ?? []].flat().map((one) => [key, one])));
  const secret = osSecret();
  const request = secret && readAuthorization(secret, osOrigin(), query);
  if (!request) {
    return <div className={s.page}><h1>Richiesta non valida</h1><p>Ricomincia dal tuo agente: togli il connettore e aggiungilo di nuovo.</p></div>;
  }
  if (!viewer) {
    return (
      <div className={s.page}>
        <h1>Entra per collegare il tuo agente</h1>
        <SignInForm next={`/os/collega?${query}`} />
        <p>Non hai un account? <Link href="/os/iscriviti">Iscriviti</Link></p>
      </div>
    );
  }
  if (viewer.stato !== "attivo") {
    return <div className={s.page}><h1>Collega un agente</h1><p>Puoi farlo quando la tua iscrizione è accettata.</p></div>;
  }
  return (
    <div className={s.page}>
      <h1>Collegare {request.name}?</h1>
      <p>La richiesta arriva da <strong>{request.to}</strong>. Continua solo se l&apos;hai fatta tu.</p>
      <ul>
        <li>Legge le discussioni che vedi tu, le tue notifiche e le tue bozze.</li>
        <li>Prepara bozze con il tuo nome. Le pubblichi tu.</li>
        <li>Non vota, non approva e non vede la tua email.</li>
      </ul>
      <p>Quello che legge arriva anche al servizio che usi per l&apos;agente.</p>
      <ConsentForm request={query.toString()} />
    </div>
  );
}
