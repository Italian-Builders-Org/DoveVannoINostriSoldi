import { publicPageMetadata } from "@/lib/page-metadata";
import { Icon } from "@/components/icons";
import { PRESS_COVERAGE, PRESS_KIND_LABEL, PRESS_VERIFIED_AT } from "@/lib/press-coverage";
import Link from "next/link";
import styles from "./parlano-di-noi.module.css";

export const metadata = publicPageMetadata({
  path: "/parlano-di-noi",
  title: "Parlano di noi",
  description: "Articoli, interviste e podcast che citano DoveVannoINostriSoldi o ne usano i dati.",
});

const DAY = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const day = (iso: string) => DAY.format(new Date(`${iso}T00:00:00Z`));

export default function PressPage() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <h1>Parlano di noi</h1>
        <p className={styles.lead}>
          {PRESS_COVERAGE.length} tra articoli, interviste e podcast che citano il sito o ne usano i dati.
        </p>
      </div>

      <ul className={styles.list}>
        {PRESS_COVERAGE.map((item) => (
          <li key={item.url} className={styles.entry}>
            {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized local WebP: no optimizer run per request */}
            <img className={styles.preview} src={item.image} alt="" width={640} height={360} loading="lazy" decoding="async" />
            <div className={styles.source}>
              <strong>{item.outlet}</strong>
              <time dateTime={item.date}>{day(item.date)}</time>
            </div>
            <h2 className={styles.title}>
              <a href={item.url} target="_blank" rel="noopener noreferrer">
                {item.title}
                <Icon name="arrow-up-right" size={20} />
              </a>
            </h2>
            <p className={styles.summary}>{item.summary}</p>
            <p className={styles.footer}>
              {PRESS_KIND_LABEL[item.kind]} · {item.author ?? new URL(item.url).hostname.replace(/^www\./u, "")}
            </p>
          </li>
        ))}
      </ul>

      <p className={styles.note}>
        Elenco controllato sulle pagine delle testate il <time dateTime={PRESS_VERIFIED_AT}>{day(PRESS_VERIFIED_AT)}</time>.
        Hai scritto di noi e manca il tuo articolo? Segnalacelo dalla pagina <Link prefetch={false} href="/supporto">Supporto</Link>.
      </p>
    </main>
  );
}
