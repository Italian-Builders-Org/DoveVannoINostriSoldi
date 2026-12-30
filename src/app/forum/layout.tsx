import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import { topicList } from "@/lib/os/public";
import { pushPublicKey } from "@/lib/os/push";
import { phoneMark, readAccess } from "@/lib/os/session";
import { PUBLIC_OS_URL } from "@/lib/site";
import { esci } from "./azioni";
import { EnterLinks, Icon, MenuButton, NavLink, NotOn, Places, ProjectLinks, Search, ThemeButton, TopicsProvider } from "./interazioni";
import { Avatar, canTakePart } from "./pezzi";
import { PhoneKeeper } from "./telefono";
import s from "./forum.module.css";

const font = Atkinson_Hyperlegible_Next({ subsets: ["latin"], display: "swap", variable: "--font-os", adjustFontFallback: false });

export const maxDuration = 30;
export const metadata: Metadata = {
  metadataBase: new URL(PUBLIC_OS_URL),
  title: { absolute: "DVNS Forum", template: "%s · DVNS Forum" },
  description: "Un forum indipendente per discutere di spesa pubblica e di come far funzionare meglio i servizi, collegato al progetto su GitHub.",
  // Closed to search engines until the first discussions are open to everyone.
  robots: { index: false, follow: false },
  manifest: "/forum/app.webmanifest",
  icons: { icon: "/forum/icone/192.png", apple: "/forum/icone/apple.png" },
  appleWebApp: { capable: true, title: "DVNS Forum", statusBarStyle: "default" },
  openGraph: { title: "DVNS Forum", description: "Discutiamo di spesa pubblica e di come far funzionare meglio i servizi.", siteName: "DVNS Forum", locale: "it_IT", type: "website" },
};

const WAITING = {
  in_attesa: "Abbiamo ricevuto la tua iscrizione. Ti risponderemo per email.",
  rifiutato: "La tua iscrizione non è stata accettata.",
  sospeso: "Il tuo account è sospeso. Per informazioni, scrivici dalla pagina Feedback.",
} as const;

export default async function OsLayout({ children }: { children: ReactNode }) {
  const { session, viewer } = await readAccess();
  // Pages with only text must open even when the database does not answer.
  const topics = await topicList().catch(() => []);
  const member = canTakePart(viewer);
  const waiting = member && viewer!.ruolo === "admin" ? viewer!.daDecidere : null;
  // Whoever runs the forum finds what to decide at the top of the notices.
  const news = viewer ? viewer.notifiche + (waiting ?? 0) : 0;
  const publicKey = member ? pushPublicKey() : null;
  return (
    // What people write stays as it is: at the root of its own address the site would take the forum for its home, which has an English version.
    <div className={`${s.os} ${font.variable}`} data-immersive-page="os" data-italian="" lang="it">
      {publicKey && <PhoneKeeper publicKey={publicKey} mark={phoneMark(session!, viewer!.nome)} unread={news} />}
      <TopicsProvider topics={topics}>
      <header className={s.top}>
        <MenuButton member={member} waiting={waiting} />
        <Link className={s.logo} href="/forum">DVNS Forum</Link>
        <Search />
        <nav className={s.nav} aria-label="Principale">
          {member ? <>
            <NotOn page="nuova"><NavLink href="/forum/nuova" label="Proponi una discussione"><Icon sign="plus" /><span className={s.wide}>Proponi</span></NavLink></NotOn>
            <NavLink href="/forum/notifiche" label={news ? `Notifiche, ${news} da leggere` : "Notifiche"}>
              <Icon sign="bell" />{news > 0 && <span className={s.badge}>{news > 99 ? "99+" : news}</span>}
            </NavLink>
            <span className={s.wide}><NavLink href="/forum/feedback" label="Feedback"><Icon sign="letter" /></NavLink></span>
            <NavLink href="/forum/profilo" label="Il tuo profilo"><Avatar value={viewer!.avatar} name={viewer!.nome} /></NavLink>
          </> : <span className={s.wide}><NavLink href="/forum/feedback" label="Feedback"><Icon sign="letter" /></NavLink></span>}
        </nav>
        {!viewer && <EnterLinks />}
      </header>
      {viewer && viewer.stato !== "attivo" && <p className={s.notice} role="status">{WAITING[viewer.stato]}</p>}
      <div className={s.frame}>
        <nav className={`${s.left} ${s.places}`} aria-label="Discussioni"><Places member={member} waiting={waiting} /></nav>
        <div className={s.body}>
          <main className={s.main}>{children}</main>
          <footer className={s.foot}>
            <p>Niente spam, pubblicità, crypto, propaganda o insulti. <Link href="/forum/regole">Leggi le regole</Link></p>
            <div>
              <Link href="/forum/come-funziona"><Icon sign="help" />Come funziona</Link>
              <Link href="/forum/app"><Icon sign="install" />App e notifiche</Link>
              <Link href="/forum/feedback"><Icon sign="letter" />Feedback</Link>
              <Link href="/forum/privacy"><Icon sign="lock" />Privacy</Link>
              <ProjectLinks />
              <ThemeButton />
              {viewer && !member && <form action={esci}><button className={s.plain}><Icon sign="exit" />Esci</button></form>}
            </div>
          </footer>
        </div>
      </div>
      </TopicsProvider>
    </div>
  );
}
