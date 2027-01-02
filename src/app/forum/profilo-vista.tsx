import Link from "next/link";
import type { ReactNode } from "react";
import { linkText, plural, type Comment, type Discussion, type Profile, type Viewer } from "@/lib/os/model";
import { WithSide } from "./colonna";
import { Avatar, CommentLines, DiscussionList } from "./pezzi";
import s from "./forum.module.css";

export type Tab = Readonly<{ id: string; label: string; href: string }>;

export function ProfileView({ profile, viewer, tabs, current, discussions, comments, header }: {
  profile: Profile; viewer: Viewer | null; tabs: readonly Tab[]; current: string;
  discussions: readonly Discussion[] | null; comments: readonly Comment[] | null; header?: ReactNode;
}) {
  const now = new Date().getTime();
  const since = profile.daQuando && new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric", timeZone: "Europe/Rome" }).format(new Date(profile.daQuando));
  return (
    <WithSide><div className={s.stackWide}>
      <div className={s.who}>
        <Avatar value={profile.avatar} name={profile.nome} big />
        <div className={s.stackTight}>
          <h1>{profile.nome}</h1>
          {profile.bio && <p>{profile.bio}</p>}
          {profile.link && <p className={s.address}><a href={profile.link} target="_blank" rel="noopener noreferrer nofollow ugc">{linkText(profile.link)}<span className={s.hidden}> (nuova scheda)</span></a></p>}
          <p className={s.mute}>{profile.github === null
            ? `${plural(profile.punti ?? 0, "punto", "punti")}, qui da ${since}`
            : <a href={`https://github.com/${encodeURIComponent(profile.github)}`} target="_blank" rel="noopener">Partecipa da GitHub</a>}</p>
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
    </div></WithSide>
  );
}
