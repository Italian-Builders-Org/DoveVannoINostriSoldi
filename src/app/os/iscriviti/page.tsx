import type { Metadata } from "next";
import Link from "next/link";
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
      <p>Leggere è libero. Per votare, commentare e proporre serve un account. Una persona legge ogni richiesta, per tenere fuori programmi automatici e truffe.</p>
      <SignUpForm openedAt={new Date().getTime()} />
      <p>Hai già un account? <Link href="/os/entra">Entra</Link>.</p>
    </div>
  );
}
