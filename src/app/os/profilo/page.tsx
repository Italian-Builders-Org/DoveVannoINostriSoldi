import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { readAccess } from "@/lib/os/session";
import { store } from "@/lib/os/store";
import { esci } from "../azioni";
import { ProfileView } from "../profilo-vista";
import s from "../os.module.css";

export const metadata: Metadata = { title: "Profilo" };

const TABS = ["discussioni", "commenti", "votati", "salvati"] as const;
const LABELS = { discussioni: "Discussioni", commenti: "Commenti", votati: "Votati", salvati: "Salvati" } as const;
export default async function OwnProfilePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { session, viewer } = await readAccess();
  if (!viewer) redirect("/os/entra");
  if (viewer.stato !== "attivo") redirect("/os");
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
      tabs={TABS.map((id) => ({ id, label: LABELS[id], href: id === "discussioni" ? "/os/profilo" : `/os/profilo?vista=${id}` }))}
      header={<div className={s.buttons}>
        <Link className={`${s.button} ${s.quiet}`} href="/os/profilo/modifica">Modifica</Link>
        {viewer.ruolo === "admin" && <Link className={`${s.button} ${s.quiet}`} href="/os/amministrazione">Amministrazione</Link>}
        <form action={esci}><button className={s.plain}>Esci</button></form>
      </div>} />
  );
}
