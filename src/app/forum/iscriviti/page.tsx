import { randomInt } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requestId, safePlace } from "@/lib/os/access";
import { AVATAR_PARTS } from "@/lib/os/avatar";
import { readAccess } from "@/lib/os/session";
import { Access } from "../accesso";
import { esci } from "../azioni";
import { Icon } from "../interazioni";
import { SignUpForm } from "../moduli";
import { Avatar } from "../pezzi";
import s from "../forum.module.css";

export const metadata: Metadata = { title: "Iscriviti" };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { viewer } = await readAccess();
  const { poi, richiesta } = await searchParams;
  const next = safePlace(poi);
  if (viewer && viewer.stato !== "in_attesa") redirect(next ?? "/forum");
  return (
    <Access>
      {viewer ? (
        <div className={s.form}>
          <Avatar value={viewer.avatar} name={viewer.nome} big />
          <div className={s.stackTight}>
            <p className={s.mute}>Passo 3 di 3</p>
            <h1>Richiesta inviata</h1>
          </div>
          <p>Ciao {viewer.nome}, leggeremo la tua richiesta e ti risponderemo per email.</p>
          <p>Nel frattempo puoi leggere le discussioni. Potrai votare e commentare quando la richiesta sarà accettata.</p>
          <div className={s.buttons}>
            <Link className={s.button} href="/forum">Leggi le discussioni</Link>
            <form action={esci}><button className={s.plain}><Icon sign="exit" />Esci</button></form>
          </div>
        </div>
      ) : (
        <SignUpForm openedAt={new Date().getTime()} face={AVATAR_PARTS.map((part) => randomInt(part.names.length))} next={next} request={requestId(richiesta)} />
      )}
    </Access>
  );
}
