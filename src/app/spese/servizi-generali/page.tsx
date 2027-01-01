import Link from "next/link";

import dossier from "@/components/dossier/dossier.module.css";
import { importo, uno } from "@/components/dossier/formato";
import { Missione } from "@/components/funzione/bilancio";
import { PaginaFunzione } from "@/components/funzione/pagina";
import { publicPageMetadata } from "@/lib/page-metadata";
import { getPublicDebtSnapshot } from "@/lib/public-debt";

// Static page: the data are read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

export const metadata = publicPageMetadata({
  path: "/spese/servizi-generali",
  title: "Quanto costano i servizi generali dello Stato e il debito",
  description: "Spesa pubblica per interessi sul debito, governo, parlamento, uffici fiscali ed esteri dal 2014 al 2024, confronto con i paesi europei e bilancio dello Stato.",
  alternates: { canonical: "/spese/servizi-generali" },
});

const VOCI = {
  GF0101: { nome: "Governo, parlamento, fisco ed esteri", spiega: "Organi politici di ogni livello, uffici finanziari e fiscali, affari esteri." },
  GF0102: { nome: "Aiuti economici all'estero", spiega: "Cooperazione con i paesi in via di sviluppo." },
  GF0103: { nome: "Servizi comuni agli uffici", spiega: "Personale, statistica, programmazione, edifici e altri servizi condivisi." },
  GF0104: { nome: "Ricerca di base", spiega: "Ricerca che non punta a un'applicazione precisa." },
  GF0105: { nome: "Ricerca e sviluppo", spiega: "Ricerca applicata ai servizi generali." },
  GF0106: { nome: "Elezioni e altri servizi", spiega: "Liste elettorali, elezioni, referendum e attività non comprese altrove." },
  GF0107: { nome: "Debito pubblico", spiega: "Interessi e altri oneri del debito, senza i rimborsi dei titoli." },
  GF0108: { nome: "Trasferimenti generali tra livelli di governo", spiega: "" },
};

export default function ServiziGeneraliPage() {
  const interessi = getPublicDebtSnapshot().annualInterest.history.at(-1)!;
  return (
    <PaginaFunzione
      codice="GF01"
      titolo="Quanto costano debito e servizi generali"
      sommario="Interessi sul debito, organi politici, uffici fiscali, esteri e ricerca di base: la spesa di tutte le amministrazioni pubbliche dal 2014 al 2024."
      inBreve="debito e servizi generali"
      voci={VOCI}
      altra={{ nome: `Interessi sul debito ${interessi.year}`, valore: importo(interessi.interestExpenseCents), nota: "serie Eurostat più recente" }}
      bilancio={<>
        <p>
          Oltre agli interessi, che nel {interessi.year} sono costati {uno(interessi.interestExpenseCents / 1e11)} miliardi, lo Stato finanzia gli organi costituzionali
          e i servizi comuni dei ministeri. Il debito ha una <Link href="/debito" prefetch={false}>pagina propria</Link>.
        </p>
        <div className={dossier.due}>
          <Missione missione="Organi costituzionali, a rilevanza costituzionale e Presidenza del Consiglio dei ministri" nome="Organi costituzionali e Presidenza del Consiglio" />
          <Missione missione="Servizi istituzionali e generali delle amministrazioni pubbliche" nome="Servizi comuni delle amministrazioni" />
        </div>
        <p className={dossier.nota}>Miliardi di euro autorizzati a inizio anno. Ogni grafico ha la propria scala.</p>
        <p>I conti in dettaglio: <Link href="/parlamento" prefetch={false}>Camera, Senato e Quirinale</Link> e <Link href="/palazzo-chigi" prefetch={false}>Palazzo Chigi</Link>.</p>
      </>}
      metodo={<p>
        La voce Debito pubblico comprende gli interessi e una parte dei costi dei servizi bancari legati al debito, per questo può essere più alta della sola serie degli interessi.
        Il personale che gestisce il debito è invece tra gli uffici finanziari.
      </p>}
    />
  );
}
