import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import { readAccess } from "@/lib/os/session";
import { bellPath } from "@/lib/os/icons";
import { PUBLIC_OS_URL } from "@/lib/site";
import { esci } from "./azioni";
import { NavLink, NotOn, ThemeButton } from "./interazioni";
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
  const member = canTakePart(viewer);
  // Whoever runs the forum finds what to decide at the top of the notices.
  const news = viewer ? viewer.notifiche + (viewer.ruolo === "admin" ? viewer.daDecidere : 0) : 0;
  return (
    <div className={`${s.os} ${font.variable}`} data-immersive-page="os">
      <header className={s.top}>
        <div className={s.inner}>
          <Link className={s.logo} href="/os">DVNS OS</Link>
          {!viewer && <NotOn page="entra"><Link className={s.enter} href="/os/entra">Entra</Link></NotOn>}
          {!viewer && <NotOn page="iscriviti"><Link className={s.button} href="/os/iscriviti">Iscriviti</Link></NotOn>}
          {member && (
            <nav className={s.nav} aria-label="Principale">
              <NavLink href="/os/notifiche" label={news ? `Notifiche, ${news} da leggere` : "Notifiche"}>
                <svg className={s.bell} viewBox="0 0 109 109" aria-hidden="true"><path d={bellPath} /></svg>
                {news > 0 && <span className={s.badge}>{news > 99 ? "99+" : news}</span>}
              </NavLink>
              <NavLink href="/os/profilo" label="Il tuo profilo"><Avatar value={viewer!.avatar} name={viewer!.nome} /></NavLink>
            </nav>
          )}
          {member && <NotOn page="nuova"><Link className={s.button} href="/os/nuova">Proponi</Link></NotOn>}
        </div>
      </header>
      {viewer && viewer.stato !== "attivo" && <p className={s.notice} role="status"><span className={s.innerBlock}>{WAITING[viewer.stato]}</span></p>}
      <main className={s.main}>{children}</main>
      <footer className={s.foot}>
        <div className={s.inner}>
          <Link href="/os/come-funziona">Come funziona</Link>
          <Link href="/os/feedback">Feedback</Link>
          <Link href="/os/privacy">Privacy</Link>
          <ThemeButton />
          {viewer && !member && <form action={esci}><button className={s.plain}>Esci</button></form>}
        </div>
      </footer>
    </div>
  );
}
