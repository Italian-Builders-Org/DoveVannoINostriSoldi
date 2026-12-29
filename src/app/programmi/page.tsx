import { ShareFactButton } from "@/components/share-fact/ShareFactButton";
import dossier from "@/components/dossier/dossier.module.css";
import { Collegamenti, Sezione } from "@/components/dossier/parti";
import { publicPageMetadata } from "@/lib/page-metadata";

export const metadata = publicPageMetadata({
  path: "/programmi",
  title: "Programmi elettorali 2027",
  description: "Quando partiti e coalizioni pubblicheranno i programmi del 2027, qui si potranno leggere le promesse accanto ai numeri ufficiali.",
});

export default function ProgrammiElettoraliPage() {
  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Programmi elettorali 2027</h1>
        <p>I programmi non sono ancora stati pubblicati. Quando lo saranno, ogni promessa con un numero (spesa, tasse, debito, posti di lavoro) sarà mostrata accanto al dato ufficiale di partenza.</p>
      </header>
      <ShareFactButton label="Condividi la pagina" title="Programmi elettorali 2027" value="In arrivo" detail="Le promesse accanto ai numeri ufficiali" path="/programmi" />

      <Sezione id="cosa" titolo="Che cosa si potrà leggere">
        <dl className={dossier.glossario}>
          <div><dt>Il testo originale</dt><dd>I documenti pubblicati da partiti, coalizioni e candidati, con data e indirizzo.</dd></div>
          <div><dt>Le promesse con un numero</dt><dd>Importi, tempi e obiettivi citati nel programma, con la frase da cui sono presi.</dd></div>
          <div><dt>Il dato di partenza</dt><dd>Quanto si spende o si incassa oggi per la stessa voce, con la fonte.</dd></div>
          <div><dt>Quello che manca</dt><dd>Se un costo o una copertura non sono indicati, la pagina lo scrive.</dd></div>
        </dl>
      </Sezione>

      <Sezione id="intanto" titolo="Da leggere intanto">
        <Collegamenti voci={[
          { href: "/governi", nome: "Pagella dei governi", testo: "Come sono cambiati conti e lavoro con ogni governo" },
          { href: "/manovra/2027", nome: "Manovra 2027", testo: "Che cosa prevede la legge di bilancio per il 2027" },
          { href: "/debito", nome: "Debito pubblico", testo: "Quanto vale e quanto costa di interessi" },
          { href: "/politici", nome: "Mappa della politica", testo: "Chi siede in Parlamento e nel governo" },
        ]} />
      </Sezione>
    </main>
  );
}
