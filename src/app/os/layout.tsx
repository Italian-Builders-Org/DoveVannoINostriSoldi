import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import { topicList } from "@/lib/os/public";
import { readAccess } from "@/lib/os/session";
import { PUBLIC_OS_URL } from "@/lib/site";
import { esci } from "./azioni";
import { Icon, MenuButton, NavLink, NotOn, Places, Search, ThemeButton, TopicsProvider } from "./interazioni";
import { Avatar, canTakePart } from "./pezzi";
import s from "./os.module.css";

const font = Atkinson_Hyperlegible_Next({ subsets: ["latin"], display: "swap", variable: "--font-os", adjustFontFallback: false });

export const maxDuration = 30;
export const metadata: Metadata = {
  metadataBase: new URL(PUBLIC_OS_URL),
  title: { absolute: "DVNS OS", template: "%s · DVNS OS" },
  description: "Un forum indipendente per discutere di come far funzionare meglio i servizi pubblici, collegato al progetto su GitHub.",
  // Closed to search engines until the first discussions are open to everyone.
  robots: { index: false, follow: false },
  openGraph: { title: "DVNS OS", description: "Discutiamo di come far funzionare meglio i servizi pubblici.", siteName: "DVNS OS", locale: "it_IT", type: "website" },
};

const WAITING = {
  in_attesa: "La tua iscrizione è arrivata. Ti rispondiamo per email.",
  rifiutato: "La tua iscrizione non è stata accettata.",
  sospeso: "Il tuo account è sospeso. Per capire perché, scrivi in Feedback.",
} as const;

export default async function OsLayout({ children }: { children: ReactNode }) {
  const { viewer } = await readAccess();
  // Pages with only text must open even when the database does not answer.
  const topics = await topicList().catch(() => []);
  const member = canTakePart(viewer);
  const waiting = member && viewer!.ruolo === "admin" ? viewer!.daDecidere : null;
  // Whoever runs the forum finds what to decide at the top of the notices.
  const news = viewer ? viewer.notifiche + (waiting ?? 0) : 0;
  return (
    <div className={`${s.os} ${font.variable}`} data-immersive-page="os">
      <TopicsProvider topics={topics}>
      <header className={s.top}>
        <MenuButton member={member} waiting={waiting} />
        <Link className={s.logo} href="/os">DVNS OS</Link>
        <Search />
        <nav className={s.nav} aria-label="Principale">
          {member ? <>
            <NotOn page="nuova"><NavLink href="/os/nuova" label="Proponi una discussione"><Icon sign="plus" /><span className={s.wide}>Proponi</span></NavLink></NotOn>
            <NavLink href="/os/notifiche" label={news ? `Notifiche, ${news} da leggere` : "Notifiche"}>
              <Icon sign="bell" />{news > 0 && <span className={s.badge}>{news > 99 ? "99+" : news}</span>}
            </NavLink>
            <span className={s.wide}><NavLink href="/os/feedback" label="Feedback"><Icon sign="letter" /></NavLink></span>
            <NavLink href="/os/profilo" label="Il tuo profilo"><Avatar value={viewer!.avatar} name={viewer!.nome} /></NavLink>
          </> : <span className={s.wide}><NavLink href="/os/feedback" label="Feedback"><Icon sign="letter" /></NavLink></span>}
        </nav>
        {!viewer && <NotOn page="entra"><Link className={s.enter} href="/os/entra">Entra</Link></NotOn>}
        {!viewer && <NotOn page="iscriviti"><Link className={s.button} href="/os/iscriviti">Iscriviti</Link></NotOn>}
      </header>
      {viewer && viewer.stato !== "attivo" && <p className={s.notice} role="status">{WAITING[viewer.stato]}</p>}
      <div className={s.frame}>
        <nav className={`${s.left} ${s.places}`} aria-label="Discussioni"><Places member={member} waiting={waiting} /></nav>
        <div className={s.body}>
          <main className={s.main}>{children}</main>
          <footer className={s.foot}>
            <p>Niente spam, pubblicità, crypto, propaganda o insulti. <Link href="/os/regole">Leggi le regole</Link></p>
            <div>
              <Link href="/os/come-funziona">Come funziona</Link>
              <Link href="/os/feedback">Feedback</Link>
              <Link href="/os/privacy">Privacy</Link>
              <ThemeButton />
              {viewer && !member && <form action={esci}><button className={s.plain}>Esci</button></form>}
            </div>
          </footer>
        </div>
      </div>
      </TopicsProvider>
    </div>
  );
}
