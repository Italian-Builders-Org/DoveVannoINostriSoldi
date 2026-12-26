import Link from "next/link";
import type { ReactNode } from "react";
import { type Comment, type Discussion, type Profile, type Viewer } from "@/lib/os/model";
import { Avatar, CommentLines, DiscussionList } from "./pezzi";
import s from "./os.module.css";

export type Tab = Readonly<{ id: string; label: string; href: string }>;

export function ProfileView({ profile, viewer, tabs, current, discussions, comments, header, aside }: {
  profile: Profile; viewer: Viewer | null; tabs: readonly Tab[]; current: string;
  discussions: readonly Discussion[] | null; comments: readonly Comment[] | null; header?: ReactNode; aside?: ReactNode;
}) {
  const now = new Date().getTime();
  const since = profile.daQuando && new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric", timeZone: "Europe/Rome" }).format(new Date(profile.daQuando));
  return (
    <div className={s.columns}>
      <div className={s.stackWide}>
        <div className={s.who}>
          <Avatar value={profile.avatar} name={profile.nome} big />
          <div className={s.stackTight}>
            <h1>{profile.nome}</h1>
            {profile.bio && <p>{profile.bio}</p>}
            <p className={s.mute}>{since ? <><strong>{profile.punti}</strong> {profile.punti === 1 ? "punto" : "punti"}, qui da {since}</> : "Partecipa da GitHub"}</p>
          </div>
        </div>
        {header}
        <div className={s.stackTight}>
          <nav className={s.tabs} aria-label="Attività">
            {tabs.map((tab) => <Link key={tab.id} href={tab.href} aria-current={tab.id === current ? "true" : undefined} prefetch={false} scroll={false}>{tab.label}</Link>)}
          </nav>
          {discussions && (discussions.length > 0 || !comments?.length) && <DiscussionList items={discussions} viewer={viewer} now={now} empty="Ancora niente." />}
          {comments && (comments.length > 0 ? <CommentLines items={comments} now={now} /> : !discussions && <p className={s.empty}>Ancora niente.</p>)}
        </div>
      </div>
      <aside className={s.stack}>
        {aside}
        {profile.github === null
          ? <div className={s.box}><h2>Punti</h2><p>Sono i voti ricevuti da discussioni e commenti: quelli a favore meno quelli contro. Non danno poteri.</p></div>
          : (
            <div className={s.box}>
              <p>Questa persona non è iscritta a DVNS OS. Quello che scrive su GitHub compare anche qui.</p>
              <div><a className={`${s.button} ${s.quiet}`} href={`https://github.com/${encodeURIComponent(profile.github)}`} target="_blank" rel="noopener">Profilo su GitHub</a></div>
            </div>
          )}
      </aside>
    </div>
  );
}
