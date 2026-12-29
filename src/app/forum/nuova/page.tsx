import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { accessPath } from "@/lib/os/access";
import { topicList } from "@/lib/os/public";
import { readAccess } from "@/lib/os/session";
import { DiscussionForm } from "../moduli";
import s from "../forum.module.css";

export const metadata: Metadata = { title: "Nuova discussione" };

export default async function NewDiscussionPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { viewer } = await readAccess();
  if (!viewer) redirect(accessPath("entra", "/forum/nuova"));
  if (viewer.stato !== "attivo") redirect("/forum");
  const wanted = (await searchParams).argomento;
  const topic = (await topicList()).find(({ id }) => id === wanted)?.id;
  return <div className={s.page}><h1>Nuova discussione</h1><DiscussionForm topics={topic ? [topic] : []} /></div>;
}
