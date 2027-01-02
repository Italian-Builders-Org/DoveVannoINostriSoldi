import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Sign } from "@/lib/os/icons";
import { dayName, discussionPath, timeAgo, type Notice } from "@/lib/os/model";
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

const SIGNS: Readonly<Record<Notice["tipo"], Sign>> = {
  commento: "comment", risposta: "reply", approvata: "check", non_approvata: "close", rimossa: "trash", issue_approvata: "issue", issue_non_approvata: "issue",
};

export default async function NoticesPage() {
  const { session, viewer } = await readAccess();
  if (!viewer) redirect(accessPath("entra", "/forum/notifiche"));
  if (viewer.stato !== "attivo") redirect("/forum");
  const notices = await store.notices(session);
  const now = new Date().getTime();
  const days = Map.groupBy(notices, (notice) => dayName(notice.creata, now));
  return (
    <div className={s.page}>
      <div className={s.between}><h1>Notifiche</h1><Link className={s.plain} href="/forum/app"><Icon sign="bell" />Attiva sul telefono</Link></div>
      <MarkRead unread={notices.some((notice) => !notice.letta)} />
      {viewer.ruolo === "admin" && viewer.daDecidere > 0 && <div><Link className={s.button} href="/forum/amministrazione">{viewer.daDecidere} da decidere</Link></div>}
      {notices.length === 0 ? <><p>Niente di nuovo. Qui arrivano le risposte ai tuoi commenti e le decisioni sulle tue discussioni.</p><div><Link className={`${s.button} ${s.quiet}`} href="/forum" prefetch={false}>Leggi le discussioni</Link></div></> : [...days].map(([day, list]) => (
        <section key={day}>
          <h2 className={s.day}>{day}</h2>
          <ul className={s.list}>
            {list.map((notice) => (
              <li key={notice.id}>
                <Link className={notice.letta ? s.noticeLine : `${s.noticeLine} ${s.unread}`} href={discussionPath(notice.discussione, notice.commento ?? undefined)} prefetch={false}>
                  <Icon sign={SIGNS[notice.tipo]} />
                  <span>{sentence(notice)}<small>{timeAgo(notice.creata, now)}</small></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
