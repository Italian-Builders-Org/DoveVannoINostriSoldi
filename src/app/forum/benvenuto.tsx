import Link from "next/link";
import { AVATAR_PARTS, avatarLayers } from "@/lib/os/avatar";
import { TOPIC_COLORS, TOPIC_ICONS, topicIconPath } from "@/lib/os/icons";
import { Icon } from "./interazioni";
import s from "./forum.module.css";

const ICONS = Object.keys(TOPIC_ICONS);
const COLORS = Object.keys(TOPIC_COLORS);
/** Bare faces more often than glasses and beards. */
const FACES = [0, 1, 0, 2, 0, 0, 3, 0, 1, 0, 2];

/** The people and the topics of the forum, always the same and never someone's real avatar. */
export function Crowd({ squares, className }: { squares: number; className: string }) {
  return (
    <div className={className} aria-hidden="true">
      {Array.from({ length: squares }, (_, index) => {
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

/** What this place is, for people who arrive without an account. */
export function Welcome() {
  return (
    <section className={s.welcome}>
      <Crowd squares={11} className={s.crowdRow} />
      <div className={s.stackTight}>
        <h1>Come spendere meglio i soldi pubblici?</h1>
        <p>Segnala una spesa che non ti torna, proponi un&apos;analisi o una riforma, vota e commenta. Per leggere non serve un account.</p>
        <div className={s.buttons}>
          <Link className={s.button} href="/forum/iscriviti"><Icon sign="person" />Partecipa</Link>
          <Link className={s.plain} href="/forum/come-funziona"><Icon sign="help" />Come funziona</Link>
        </div>
      </div>
    </section>
  );
}
