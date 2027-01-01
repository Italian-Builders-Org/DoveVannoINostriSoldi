import Link from "next/link";
import styles from "@/components/accesso-civico/accesso-civico.module.css";
import { Timeline } from "@/components/accesso-civico/timeline";
import { listProcedures } from "@/lib/accesso-civico/procedures";
import { publicPageMetadata } from "@/lib/page-metadata";
import { EntitySearch } from "./entity-search";

export const metadata = publicPageMetadata({
  path: "/accesso-civico",
  title: "Accesso civico",
  description: "Richiesta di accesso civico generalizzato (FOIA) per gli enti di IndicePA: recapiti, testo pronto e scadenze.",
});

const GROUPS = [
  { title: "Amministrazioni centrali", match: (code: string) => !code.startsWith("c_"), label: (name: string) => name },
  { title: "Capoluoghi", match: (code: string) => code.startsWith("c_"), label: (name: string) => name.replace(/^Comune di /u, "") },
];

export default function AccessoCivicoPage() {
  const procedures = listProcedures();
  return (
    <main className="shell page">
      <div className={styles.hero}>
        <h1>Accesso civico</h1>
        <EntitySearch />
      </div>

      {GROUPS.map((group) => {
        const rows = procedures
          .filter((row) => group.match(row.codiceIpa))
          .map((row) => ({ code: row.codiceIpa, name: group.label(row.ente) }))
          .sort((a, b) => a.name.localeCompare(b.name, "it"));
        return (
          <section key={group.title} className={styles.group} aria-label={group.title}>
            <h2>{group.title}</h2>
            <ul>
              {rows.map((row) => (
                <li key={row.code}>
                  <Link href={`/enti/${encodeURIComponent(row.code)}/accesso-civico`} prefetch={false}>{row.name}</Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <Timeline />
    </main>
  );
}
