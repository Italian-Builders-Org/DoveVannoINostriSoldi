import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { gitHubLinkReady } from "@/lib/os/github";
import { readAccess } from "@/lib/os/session";
import { store } from "@/lib/os/store";
import { scollegaGitHub } from "../azioni";
import { DeleteAccountForm } from "../moduli";
import { ProfileView } from "../profilo-vista";
import s from "../os.module.css";

export const metadata: Metadata = { title: "Profilo" };

const TABS = ["discussioni", "commenti", "votati", "salvati"] as const;
const LABELS = { discussioni: "Discussioni", commenti: "Commenti", votati: "Votati", salvati: "Salvati" } as const;
const OUTCOMES: Record<string, string> = {
  collegato: "Account GitHub collegato.",
  annullato: "Il collegamento con GitHub non è stato completato.",
  "gia-usato": "Questo account GitHub è già collegato a un'altra persona.",
  errore: "GitHub non ha risposto. Riprova tra qualche minuto.",
  "non-disponibile": "Il collegamento con GitHub non è ancora attivo.",
};

export default async function OwnProfilePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { session, viewer } = await readAccess();
  if (!viewer) redirect("/os/entra");
  if (viewer.stato !== "attivo") redirect("/os");
  const query = await searchParams;
  const current = TABS.find((tab) => tab === query.vista) ?? "discussioni";
  const [profile, discussions, comments] = await Promise.all([
    store.profile(viewer.nome),
    current === "commenti" ? null : store.list(session, {
      sort: "nuove", limit: 50, author: current === "discussioni" ? viewer.nome : null,
      only: current === "votati" ? "votate" : current === "salvati" ? "salvate" : null,
    }),
    current === "commenti" ? store.commentsBy(session, viewer.nome, null) : current === "votati" ? store.commentsBy(session, null, "votate") : null,
  ]);
  const outcome = typeof query.github === "string" ? OUTCOMES[query.github] : undefined;
  return (
    <ProfileView profile={profile!} viewer={viewer} current={current} discussions={discussions} comments={comments}
      tabs={TABS.map((id) => ({ id, label: LABELS[id], href: id === "discussioni" ? "/os/profilo" : `/os/profilo?vista=${id}` }))}
      header={<>
        {outcome && <p className={s.box} role="status">{outcome}</p>}
        <div><Link className={`${s.button} ${s.quiet}`} href="/os/profilo/modifica">Modifica avatar e profilo</Link></div>
      </>}
      aside={<>
        <div className={s.box}>
          <h2>GitHub</h2>
          {viewer.github
            ? <><p>Collegato come <strong>{viewer.github}</strong>. Quello che scrivi esce su GitHub con il tuo nome.</p>
              <form action={scollegaGitHub}><button className={`${s.button} ${s.quiet}`}>Scollega</button></form></>
            : <><p>Non collegato. Quello che scrivi arriva su GitHub da un account di DVNS OS, con il tuo nome accanto.</p>
              {gitHubLinkReady() && <div><a className={`${s.button} ${s.quiet}`} href="/api/os/github/accedi">Collega GitHub</a></div>}</>}
        </div>
        {viewer.ruolo !== "admin" && <DeleteAccountForm />}
      </>} />
  );
}
