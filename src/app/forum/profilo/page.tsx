import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { accessPath } from "@/lib/os/access";
import { readAccess } from "@/lib/os/session";
import { store } from "@/lib/os/store";
import { esci } from "../azioni";
import { Icon } from "../interazioni";
import { ProfileView } from "../profilo-vista";
import s from "../forum.module.css";

export const metadata: Metadata = { title: "Profilo" };

const TABS = ["discussioni", "commenti", "votati", "salvati"] as const;
const LABELS = { discussioni: "Discussioni", commenti: "Commenti", votati: "Votati", salvati: "Salvati" } as const;
export default async function OwnProfilePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { session, viewer } = await readAccess();
  if (!viewer) redirect(accessPath("entra", "/forum/profilo"));
  if (viewer.stato !== "attivo") redirect("/forum");
  const query = await searchParams;
  const current = TABS.find((tab) => tab === query.vista) ?? "discussioni";
  const [profile, discussions, comments] = await Promise.all([
    store.profile(viewer.nome),
    current === "commenti" ? null : store.list(session, {
      sort: "nuove", limit: 50, author: current === "discussioni" ? viewer.nome : null,
      only: current === "votati" ? "votate" : current === "salvati" ? "salvate" : null,
    }),
    current === "commenti" ? store.commentsBy(session, viewer.nome, null) : current === "votati" ? store.commentsBy(session, null, "votate") : null,
  ]);
  return (
    <ProfileView profile={profile!} viewer={viewer} current={current} discussions={discussions} comments={comments}
      tabs={TABS.map((id) => ({ id, label: LABELS[id], href: id === "discussioni" ? "/forum/profilo" : `/forum/profilo?vista=${id}` }))}
      header={<div className={s.buttons}>
        <Link className={`${s.button} ${s.quiet}`} href="/forum/profilo/modifica"><Icon sign="pencil" />Modifica</Link>
        <Link className={`${s.button} ${s.quiet}`} href="/forum/agente"><Icon sign="agent" />Assistente AI</Link>
        <form action={esci}><button className={s.plain}><Icon sign="exit" />Esci</button></form>
      </div>} />
  );
}
