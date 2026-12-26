import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import { readAccess } from "@/lib/os/session";
import { PUBLIC_OS_URL, PUBLIC_SITE_URL } from "@/lib/site";
import { esci } from "./azioni";
import { NavLink, ThemeButton } from "./interazioni";
import { canTakePart } from "./pezzi";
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

const Badge = ({ count, what }: { count: number; what: string }) => count > 0
  ? <span className={s.badge}>{count > 99 ? "99+" : count}<span className={s.hidden}> {what}</span></span> : null;

const WAITING = {
  in_attesa: "La tua iscrizione è arrivata. Una persona la legge e ti risponde per email. Intanto puoi leggere tutto.",
  rifiutato: "La tua iscrizione non è stata accettata. Puoi continuare a leggere.",
  sospeso: "Il tuo account è sospeso. Per capire perché, scrivici dalla pagina Feedback.",
} as const;

export default async function OsLayout({ children }: { children: ReactNode }) {
  const { viewer } = await readAccess();
  const member = canTakePart(viewer);
  return (
    <div className={`${s.os} ${font.variable}`} data-immersive-page="os">
      <header className={s.top}>
        <div className={s.inner}>
          <Link className={s.logo} href="/os">DVNS OS</Link>
          <nav className={s.nav} aria-label="Principale">
            <NavLink href="/os" exact>Discussioni</NavLink>
            {!viewer && <NavLink href="/os/come-funziona">Come funziona</NavLink>}
            {member && <NavLink href="/os/notifiche">Notifiche <Badge count={viewer!.notifiche} what="da leggere" /></NavLink>}
            {member && <NavLink href="/os/profilo">Profilo</NavLink>}
            {member && viewer!.ruolo === "admin" && <NavLink href="/os/amministrazione">Amministrazione <Badge count={viewer!.daDecidere} what="da decidere" /></NavLink>}
            <NavLink href="/os/feedback">Feedback</NavLink>
          </nav>
          <div className={s.buttons}>
            {!viewer && <Link className={s.enter} href="/os/entra">Entra</Link>}
            {!viewer && <Link className={s.button} href="/os/iscriviti">Iscriviti</Link>}
            {member && <Link className={s.button} href="/os/nuova">Nuova discussione</Link>}
          </div>
        </div>
      </header>
      {viewer && viewer.stato !== "attivo" && <p className={s.notice} role="status"><span className={s.innerBlock}>{WAITING[viewer.stato]}</span></p>}
      <main className={s.main}>{children}</main>
      <footer className={s.foot}>
        <div className={s.innerBlock}>
          <p>DVNS OS è indipendente dai partiti e dagli enti pubblici. Non ti chiederemo mai soldi, password o documenti.</p>
          <p className={s.mute}>Confini dell&apos;Italia: ISTAT 2026, CC BY 4.0.</p>
          <div className={s.actions}>
            <Link href="/os/come-funziona">Come funziona</Link>
            <Link href="/os/privacy">Privacy</Link>
            <a href={PUBLIC_SITE_URL}>Dove vanno i nostri soldi</a>
            <ThemeButton />
            {viewer && <form action={esci}><button className={s.plain}>Esci</button></form>}
          </div>
        </div>
      </footer>
    </div>
  );
}
