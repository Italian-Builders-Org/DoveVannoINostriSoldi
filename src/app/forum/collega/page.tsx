import type { Metadata } from "next";
import { readAuthorization } from "@/lib/os/agent-oauth";
import { osSecret } from "@/lib/os/github";
import { osOrigin } from "@/lib/os/outside";
import { readAccess } from "@/lib/os/session";
import { Access } from "../accesso";
import { ConsentForm } from "../agente/moduli";
import { SignInForm } from "../moduli";
import s from "../forum.module.css";

export const metadata: Metadata = { title: "Collega un assistente AI", referrer: "no-referrer" };

/** Where an agent sends its member to ask for access (OAuth authorization endpoint). */
export default async function ConnectPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { viewer } = await readAccess();
  const query = new URLSearchParams(Object.entries(await searchParams).flatMap(([key, value]) => [value ?? []].flat().map((one) => [key, one])));
  const secret = osSecret();
  const request = secret && readAuthorization(secret, osOrigin(), query);
  if (!request) {
    return <div className={s.page}><h1>Richiesta non valida</h1><p>Torna al tuo assistente, elimina il collegamento al forum e crealo di nuovo.</p></div>;
  }
  if (!viewer) {
    return <Access><SignInForm title="Entra per collegare il tuo assistente" next={`/forum/collega?${query}`} keep={false} /></Access>;
  }
  if (viewer.stato !== "attivo") {
    return <div className={s.page}><h1>Collega un assistente AI</h1><p>Potrai farlo quando la tua iscrizione sarà accettata.</p></div>;
  }
  return (
    <div className={s.page}>
      <h1>Collegare {request.name}?</h1>
      <p>La richiesta arriva da <strong>{request.to}</strong>. Continua solo se l&apos;hai fatta tu.</p>
      <ul>
        <li>Può leggere le discussioni che vedi tu, le tue notifiche e le tue bozze.</li>
        <li>Può preparare bozze a tuo nome. Solo tu puoi pubblicarle.</li>
        <li>Non può votare, approvare o vedere la tua email.</li>
      </ul>
      <p>Il servizio che fornisce l&apos;assistente riceve i testi che l&apos;assistente legge.</p>
      <ConsentForm request={query.toString()} />
    </div>
  );
}
