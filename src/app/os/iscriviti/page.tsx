import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { readAccess } from "@/lib/os/session";
import { SignUpForm } from "../moduli";
import s from "../os.module.css";

export const metadata: Metadata = { title: "Iscriviti" };

export default async function SignUpPage() {
  if ((await readAccess()).viewer) redirect("/os");
  return (
    <div className={s.page}>
      <h1>Iscriviti</h1>
      <p>Una persona legge ogni richiesta e ti risponde per email.</p>
      <SignUpForm openedAt={new Date().getTime()} />
    </div>
  );
}
