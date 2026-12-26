import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { gitHubLinkReady } from "@/lib/os/github";
import { readAccess } from "@/lib/os/session";
import { scollegaGitHub } from "../../azioni";
import { DeleteAccountForm, ProfileForm } from "../../moduli";
import s from "../../os.module.css";

export const metadata: Metadata = { title: "Modifica il profilo" };

const OUTCOMES: Record<string, string> = {
  collegato: "Account GitHub collegato.",
  annullato: "Il collegamento con GitHub non è stato completato.",
  "gia-usato": "Questo account GitHub è già collegato a un'altra persona.",
  errore: "GitHub non ha risposto. Riprova tra qualche minuto.",
  "non-disponibile": "Il collegamento con GitHub non è ancora attivo.",
};

export default async function EditProfilePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { viewer } = await readAccess();
  if (!viewer) redirect("/os/entra");
  if (viewer.stato !== "attivo") redirect("/os");
  const { github } = await searchParams;
  const outcome = typeof github === "string" ? OUTCOMES[github] : undefined;
  return (
    <div className={s.stackWide}>
      <h1>Modifica il profilo</h1>
      {outcome && <p className={s.box} role="status">{outcome}</p>}
      <ProfileForm avatar={viewer.avatar} bio={viewer.bio} />
      <div>
        {viewer.github ? (
          <form className={s.setting} action={scollegaGitHub}><span>GitHub: scrivi come <strong>{viewer.github}</strong></span><button className={s.plain}>Scollega</button></form>
        ) : gitHubLinkReady() && (
          <p className={s.setting}><span>Scrivi su GitHub con il tuo nome</span><a className={s.plain} href="/api/os/github/accedi">Collega GitHub</a></p>
        )}
        {viewer.ruolo !== "admin" && <DeleteAccountForm />}
      </div>
    </div>
  );
}
