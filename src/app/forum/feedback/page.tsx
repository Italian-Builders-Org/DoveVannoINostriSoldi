import type { Metadata } from "next";
import { readAccess } from "@/lib/os/session";
import { FeedbackForm } from "../moduli";
import s from "../forum.module.css";

export const metadata: Metadata = { title: "Feedback" };

export default async function FeedbackPage() {
  const { viewer } = await readAccess();
  return (
    <div className={s.page}>
      <h1>Feedback</h1>
      <FeedbackForm visitor={!viewer} />
    </div>
  );
}
