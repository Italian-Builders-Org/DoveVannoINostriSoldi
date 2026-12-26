import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { profilePath } from "@/lib/os/model";
import { readAccess } from "@/lib/os/session";
import { store } from "@/lib/os/store";
import { sospendi } from "../../azioni";
import { DecisionForm } from "../../moduli";
import { ProfileView } from "../../profilo-vista";
import s from "../../os.module.css";

type Props = { params: Promise<{ nome: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

async function readName(params: Props["params"]): Promise<string> {
  try {
    const name = decodeURIComponent((await params).nome).normalize("NFC");
    if (name.length >= 1 && name.length <= 60) return name;
  } catch { /* A broken address is a missing page. */ }
  notFound();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: await readName(params) };
}

export default async function PersonPage({ params, searchParams }: Props) {
  const name = await readName(params);
  const { session, viewer } = await readAccess();
  if (viewer && viewer.stato === "attivo" && viewer.nome.toLowerCase() === name.toLowerCase()) redirect("/os/profilo");
  const profile = await store.profile(name);
  if (!profile) notFound();
  const current = (await searchParams).vista === "commenti" ? "commenti" : "discussioni";
  const here = profilePath(profile.nome);
  const [discussions, comments] = current === "discussioni"
    ? [await store.list(session, { sort: "nuove", author: profile.nome, limit: 50 }), null]
    : [null, await store.commentsBy(session, profile.nome, null)];
  return (
    <ProfileView profile={profile} viewer={viewer} current={current} discussions={discussions} comments={comments}
      tabs={[{ id: "discussioni", label: "Discussioni", href: here }, { id: "commenti", label: "Commenti", href: `${here}?vista=commenti` }]}
      aside={viewer?.ruolo === "admin" && profile.github === null && (
        <details className={s.danger}>
          <summary>Sospendi o riattiva</summary>
          <DecisionForm action={sospendi} hidden={{ nome: profile.nome }} yes="Sospendi" no="Riattiva" hint="Resta nel registro delle decisioni." />
        </details>
      )} />
  );
}
