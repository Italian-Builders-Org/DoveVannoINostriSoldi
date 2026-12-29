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
  path: "/spese/sicurezza",
  title: "Quanto spende l'Italia per sicurezza e giustizia",
  description: "Spesa pubblica per polizia, vigili del fuoco, tribunali e carceri dal 2014 al 2024, confronto con i paesi europei e bilancio dello Stato fino al 2026.",
  alternates: { canonical: "/spese/sicurezza" },
});

const VOCI = {
  GF0301: { nome: "Polizia", spiega: "Forze di polizia, controllo delle frontiere e delle coste, polizia stradale." },
  GF0302: { nome: "Vigili del fuoco", spiega: "Prevenzione e spegnimento degli incendi, soccorso." },
  GF0303: { nome: "Tribunali", spiega: "Processi civili e penali, avvocati pagati dallo Stato." },
  GF0304: { nome: "Carceri", spiega: "Istituti di pena e altri luoghi di detenzione." },
  GF0305: { nome: "Ricerca e sviluppo", spiega: "Ricerca applicata alla sicurezza e alla giustizia." },
  GF0306: { nome: "Altre spese", spiega: "Amministrazione e attività che non rientrano nelle altre voci." },
};
const ORDINE = "Ordine pubblico e sicurezza";
const GIUSTIZIA = "Giustizia";

export default function SicurezzaPage() {
  const [ordine, giustizia] = [leggiMissione(ORDINE), leggiMissione(GIUSTIZIA)];
  const anno = ordine.anni.at(-1);
  return (
    <PaginaFunzione
      codice="GF03"
      titolo="Quanto spendiamo per sicurezza e giustizia"
      sommario="Polizia, vigili del fuoco, tribunali e carceri: la spesa di tutte le amministrazioni pubbliche dal 2014 al 2024 e il confronto con gli altri paesi europei."
      inBreve="sicurezza e giustizia"
      voci={VOCI}
      altra={{ nome: `Bilancio dello Stato ${anno}`, valore: importo(ordine.valori.at(-1)! + giustizia.valori.at(-1)!), nota: "missioni Ordine pubblico e Giustizia" }}
      bilancio={<>
        <p>Nella legge di bilancio la spesa è divisa tra due missioni principali. Vigili del fuoco e protezione civile stanno in una terza, il Soccorso civile.</p>
        <div className={dossier.due}>
          <Missione missione={ORDINE} nome="Ordine pubblico e sicurezza" />
          <Missione missione={GIUSTIZIA} nome="Giustizia, comprese le carceri" />
        </div>
        <p className={dossier.nota}>Miliardi di euro autorizzati a inizio anno.</p>
      </>}
      metodo={<p>Le forze armate sono nella funzione <Link href="/spese/difesa" prefetch={false}>difesa</Link>. L&apos;importo della spesa non dice quanti reati si commettono né quanto durano i processi.</p>}
    />
  );
}
