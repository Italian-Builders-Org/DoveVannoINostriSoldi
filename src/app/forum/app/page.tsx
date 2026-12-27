import type { Metadata } from "next";
import Link from "next/link";
import { accessPath } from "@/lib/os/access";
import { pushPublicKey } from "@/lib/os/push";
import { phoneMark, readAccess } from "@/lib/os/session";
import { canTakePart } from "../pezzi";
import { Install, Notices } from "../telefono";
import s from "../forum.module.css";

export const metadata: Metadata = { title: "App e notifiche" };

export default async function AppPage() {
  const { session, viewer } = await readAccess();
  const publicKey = pushPublicKey();
  return (
    <div className={s.stackWide}>
      <h1>App e notifiche</h1>
      <section className={s.stackTight}>
        <h2>Installa il forum</h2>
        <Install />
      </section>
      <section className={s.stackTight}>
        <h2>Notifiche</h2>
        <p>Ricevi una notifica per le risposte, i commenti alle tue discussioni e le decisioni sulle tue proposte.</p>
        {canTakePart(viewer) && publicKey ? <Notices publicKey={publicKey} mark={phoneMark(session!, viewer!.nome)} />
          : viewer ? <p>Potrai attivare le notifiche quando la tua iscrizione sarà accettata.</p>
          : <p><Link href={accessPath("entra", "/forum/app")}>Entra</Link> per attivare le notifiche.</p>}
      </section>
    </div>
  );
}
