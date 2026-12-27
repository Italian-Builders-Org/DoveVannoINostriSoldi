import Link from "next/link";
import type { ReactNode } from "react";
import { AVATAR_PARTS, avatarLayers } from "@/lib/os/avatar";
import { TOPIC_COLORS, TOPIC_ICONS, topicIconPath } from "@/lib/os/icons";
import { Icon, ProjectLinks, ThemeButton } from "./interazioni";
import s from "./forum.module.css";

const ICONS = Object.keys(TOPIC_ICONS);
const COLORS = Object.keys(TOPIC_COLORS);
/** Enough squares for a tall screen: what does not fit is cut. */
const SQUARES = Array.from({ length: 48 }, (_, index) => index);

/** Bare faces more often than glasses and beards. */
const FACES = [0, 1, 0, 2, 0, 0, 3, 0, 1, 0, 2];

/** The people and the topics of the forum, always the same and never someone's real avatar. */
function Crowd() {
  return (
    <div className={s.crowd} aria-hidden="true">
      {SQUARES.map((index) => {
        if (index % 7 === 3) {
          const topic = (index - 3) / 7;
          return <svg key={index} viewBox="-55 -55 219 219" style={{ background: COLORS[(topic * 4 + 2) % COLORS.length] }}><path d={topicIconPath(ICONS[topic % ICONS.length]!)} /></svg>;
        }
        // Different steps for each part, so that two equal faces are never close. The background never repeats next to itself.
        const face = [index * 5 + 1, index * 7 + (index >> 2), index * 3 + (index >> 3), FACES[index % FACES.length]!, index * 3 + 2, index + (index >> 2)]
          .map((value, part) => value % (part === 2 ? 5 : AVATAR_PARTS[part]!.names.length));
        return <svg key={index} viewBox="0 0 12 12" shapeRendering="crispEdges">{avatarLayers(face).map((layer, at) => <path key={at} d={layer.d} fill={layer.fill} />)}</svg>;
      })}
    </div>
  );
}

/** Signing in and signing up have a screen of their own: forum.module.css hides the bar, the places and the footer around it. */
export function Access({ children }: { children: ReactNode }) {
  return (
    <div className={s.access}>
      <Crowd />
      <div className={s.accessSide}>
        <div className={s.between}>
          <Link className={s.logo} href="/forum">DVNS Forum</Link>
          <Link className={s.plain} href="/forum">Leggi senza account</Link>
        </div>
        <div className={s.accessBody}>{children}</div>
        <div className={s.accessFoot}>
          <Link className={s.plain} href="/forum/come-funziona"><Icon sign="help" />Come funziona</Link>
          <Link className={s.plain} href="/forum/regole"><Icon sign="rules" />Regole</Link>
          <Link className={s.plain} href="/forum/privacy"><Icon sign="lock" />Privacy</Link>
          <ProjectLinks />
          <ThemeButton />
        </div>
      </div>
    </div>
  );
}
