import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { accessPath } from "@/lib/os/access";
import { readAccess } from "@/lib/os/session";
import { DiscussionForm } from "../moduli";
import s from "../os.module.css";

export const metadata: Metadata = { title: "Nuova discussione" };

export default async function NewDiscussionPage() {
  const { viewer } = await readAccess();
  if (!viewer) redirect(accessPath("entra", "/os/nuova"));
  if (viewer.stato !== "attivo") redirect("/os");
  return <div className={s.page}><h1>Nuova discussione</h1><DiscussionForm /></div>;
}
