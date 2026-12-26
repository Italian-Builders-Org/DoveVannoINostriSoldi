import type { Metadata } from "next";
import { readAccess } from "@/lib/os/session";
import { FeedbackForm } from "../moduli";
import s from "../os.module.css";

export const metadata: Metadata = { title: "Feedback" };

export default async function FeedbackPage() {
  const { viewer } = await readAccess();
  return (
    <div className={s.page}>
      <h1>Feedback</h1>
      <p>Manca qualcosa? Vorresti una sezione nuova? Qualcosa non funziona? Scrivilo qui. Arriva direttamente a chi gestisce DVNS OS e non viene pubblicato.</p>
      <FeedbackForm visitor={!viewer} />
    </div>
  );
}
