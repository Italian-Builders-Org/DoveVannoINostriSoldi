import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { accessPath } from "@/lib/os/access";
import { readAccess } from "@/lib/os/session";
import { DeleteAccountForm, ProfileForm } from "../../moduli";
import s from "../../forum.module.css";

export const metadata: Metadata = { title: "Modifica il profilo" };

export default async function EditProfilePage() {
  const { viewer } = await readAccess();
  if (!viewer) redirect(accessPath("entra", "/forum/profilo/modifica"));
  if (viewer.stato !== "attivo") redirect("/forum");
  return (
    <div className={s.stackWide}>
      <h1>Modifica il profilo</h1>
      <ProfileForm avatar={viewer.avatar} bio={viewer.bio} />
      {viewer.ruolo !== "admin" && <DeleteAccountForm />}
    </div>
  );
}
