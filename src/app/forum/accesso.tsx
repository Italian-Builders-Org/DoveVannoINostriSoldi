import Link from "next/link";
import type { ReactNode } from "react";
import { Crowd } from "./benvenuto";
import { Icon, ProjectLinks, ThemeButton } from "./interazioni";
import s from "./forum.module.css";

/** Enough squares for a tall screen: what does not fit is cut. */
const SQUARES = 48;

/** Signing in and signing up have a screen of their own: forum.module.css hides the bar, the places and the footer around it. */
export function Access({ children }: { children: ReactNode }) {
  return (
    <div className={s.access}>
      <Crowd squares={SQUARES} className={s.crowd} />
      <div className={s.accessSide}>
        <div className={s.between}>
          <Link className={s.logo} href="/forum">DVNS Forum</Link>
          <Link className={s.plain} href="/forum">Leggi senza account</Link>
        </div>
        <div className={s.accessBody}>{children}</div>
        <div className={s.accessFoot}>
          <Link href="/forum/come-funziona"><Icon sign="help" />Come funziona</Link>
          <Link href="/forum/regole"><Icon sign="rules" />Regole</Link>
          <Link href="/forum/privacy"><Icon sign="lock" />Privacy</Link>
          <ProjectLinks />
          <ThemeButton />
        </div>
      </div>
    </div>
  );
}
