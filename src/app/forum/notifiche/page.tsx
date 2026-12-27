import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { discussionPath, timeAgo, type Notice } from "@/lib/os/model";
import { accessPath } from "@/lib/os/access";
import { readAccess } from "@/lib/os/session";
import { store } from "@/lib/os/store";
import { Icon, MarkRead } from "../interazioni";
import s from "../forum.module.css";

export const metadata: Metadata = { title: "Notifiche" };

function sentence({ tipo, da, titolo, motivo }: Notice): string {
  const who = da ?? "Qualcuno";
  if (tipo === "commento") return `${who} ha commentato «${titolo}»`;
  if (tipo === "risposta") return `${who} ti ha risposto in «${titolo}»`;
  if (tipo === "approvata") return `La tua discussione «${titolo}» è stata approvata`;
  if (tipo === "non_approvata") return `La tua discussione «${titolo}» non è stata approvata${motivo ? `: ${motivo}` : ""}`;
  if (tipo === "issue_approvata") return `La tua richiesta di issue per «${titolo}» è stata approvata`;
  if (tipo === "issue_non_approvata") return `La tua richiesta di issue per «${titolo}» non è stata approvata${motivo ? `: ${motivo}` : ""}`;
  return "Un tuo contenuto è stato rimosso";
}

export default async function NoticesPage() {
  const { session, viewer } = await readAccess();
  if (!viewer) redirect(accessPath("entra", "/forum/notifiche"));
  if (viewer.stato !== "attivo") redirect("/forum");
  const notices = await store.notices(session);
  const now = new Date().getTime();
  return (
    <div className={s.page}>
      <div className={s.between}><h1>Notifiche</h1><Link className={s.plain} href="/forum/app"><Icon sign="bell" />Attiva sul telefono</Link></div>
      <MarkRead unread={notices.some((notice) => !notice.letta)} />
      {viewer.ruolo === "admin" && viewer.daDecidere > 0 && <div><Link className={s.button} href="/forum/amministrazione">{viewer.daDecidere} da decidere</Link></div>}
      {notices.length === 0 ? <p>Niente di nuovo.</p> : (
        <ul className={s.list}>
          {notices.map((notice) => (
            <li key={notice.id} className={s.rowPlain}>
              <Link className={notice.letta ? s.noticeLine : `${s.noticeLine} ${s.unread}`} href={discussionPath(notice.discussione, notice.commento ?? undefined)} prefetch={false}>{sentence(notice)}</Link>
              <p className={`${s.small} ${s.mute}`}>{timeAgo(notice.creata, now)}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
