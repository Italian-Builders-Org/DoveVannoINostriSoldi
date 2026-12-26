import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { readAccess } from "@/lib/os/session";
import { SignInForm } from "../moduli";
import s from "../os.module.css";

export const metadata: Metadata = { title: "Entra" };

export default async function SignInPage() {
  if ((await readAccess()).viewer) redirect("/os");
  return (
    <div className={s.page}>
      <h1>Entra</h1>
      <SignInForm />
    </div>
  );
}
