import Link from "next/link";
import { Icon, type IconName } from "./icons";
import { SECTION_HUES } from "@/lib/section-hues";
import styles from "./dossier-link.module.css";

type Dossier = {
  icon: IconName;
  href: string;
  title: string;
  description: string;
  period: string;
};

export function DossierLink({ dossier, section }: {
  dossier: Dossier;
  section: "economy" | "institutions" | "simulators";
}) {
  const Heading = section === "simulators" ? "h2" : "h3";
  return (
    <article className={styles.entry}>
      <Heading>
        <Link href={dossier.href} prefetch={false} data-institution-link={section === "institutions" || undefined}>
          <Icon className={styles.icon} name={dossier.icon} size={22} style={{ color: SECTION_HUES[section] }} />
          {dossier.title}
          <Icon className={styles.arrow} name="arrow-right" size={20} />
        </Link>
      </Heading>
      <p>{dossier.description}</p>
      <span>{dossier.period}</span>
    </article>
  );
}
