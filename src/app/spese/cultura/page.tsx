import Link from "next/link";

import dossier from "@/components/dossier/dossier.module.css";
import { importo } from "@/components/dossier/formato";
import { Missione } from "@/components/funzione/bilancio";
import { PaginaFunzione } from "@/components/funzione/pagina";
import { leggiMissione } from "@/lib/funzione-spesa";
import { publicPageMetadata } from "@/lib/page-metadata";

// Static page: the data are read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

export const metadata = publicPageMetadata({
  path: "/spese/cultura",
  title: "Quanto spende l'Italia per cultura, sport e tempo libero",
  description: "Spesa pubblica per musei, spettacolo, sport, radio, tv e culto dal 2014 al 2024, confronto con i paesi europei e bilancio dello Stato fino al 2026.",
  alternates: { canonical: "/spese/cultura" },
});

const VOCI = {
  GF0801: { nome: "Sport e tempo libero", spiega: "Impianti e attività sportive, parchi, spiagge, aree gioco." },
  GF0802: { nome: "Cultura", spiega: "Musei, biblioteche, monumenti, teatri, cinema, concerti." },
  GF0803: { nome: "Radio, tv ed editoria", spiega: "Servizi radiotelevisivi e pubblicazioni." },
  GF0804: { nome: "Culto e associazioni", spiega: "Servizi religiosi, associazioni civiche, giovanili e sociali." },
  GF0805: { nome: "Ricerca e sviluppo", spiega: "Ricerca applicata a cultura, sport e culto." },
  GF0806: { nome: "Altre spese", spiega: "Amministrazione e attività che non rientrano nelle altre voci." },
};
const BENI = "Tutela e valorizzazione dei beni e attivita' culturali e paesaggistici";
const SPORT = "Giovani e sport";

export default function CulturaPage() {
  const beni = leggiMissione(BENI);
  return (
    <PaginaFunzione
      codice="GF08"
      titolo="Quanto spendiamo per cultura e tempo libero"
      sommario="Musei, spettacolo, sport, radio, tv e culto: la spesa di tutte le amministrazioni pubbliche dal 2014 al 2024 e il confronto con gli altri paesi europei."
      inBreve="cultura, sport e tempo libero"
      voci={VOCI}
      nota="Radio, tv ed editoria passa da 0,2 miliardi nel 2015 a 3,1 nel 2016. Per questo il confronto con gli anni precedenti richiede cautela."
      altra={{ nome: `Beni culturali nel bilancio ${beni.anni.at(-1)}`, valore: importo(beni.valori.at(-1)!), nota: "stanziamento dello Stato" }}
      bilancio={<>
        <p>La legge di bilancio ha una missione per i beni culturali e una per i giovani e lo sport. Comuni e Regioni spendono in aggiunta, con i propri bilanci.</p>
        <div className={dossier.due}>
          <Missione missione={BENI} nome="Beni e attività culturali" />
          <Missione missione={SPORT} nome="Giovani e sport" />
        </div>
        <p className={dossier.nota}>Miliardi di euro autorizzati a inizio anno. Ogni grafico ha la propria scala.</p>
      </>}
      metodo={<p>Fondi, contributi e grandi eventi sportivi sono nella pagina <Link href="/spese/sport" prefetch={false}>Sport</Link>. Quegli importi non si aggiungono a questi.</p>}
    />
  );
}
