import Link from "next/link";

import dossier from "@/components/dossier/dossier.module.css";
import { numero, uno } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { Andamento, conSegno, Griglia, Righe, Serie, Tabella, variazione } from "@/components/economia/grafici";
import { getEdiliziaView } from "@/lib/edilizia-page";
import { publicPageMetadata } from "@/lib/page-metadata";

// Static page: the data are read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

export const metadata = publicPageMetadata({
  path: "/edilizia",
  title: "Edilizia: i permessi di costruire in Italia",
  description:
    "Quante nuove case si autorizzano ogni anno in Italia, quanto sono grandi, quanti capannoni, negozi e uffici: i permessi di costruire ISTAT dal 2015 al 2025.",
  alternates: { canonical: "/edilizia" },
});

const scrivi = (v: number | null, formato: (n: number) => string = numero) => (v === null ? "non disponibile" : formato(v));
const milioni = (n: number) => `${uno(n / 1e6)} milioni di m³`;
const cambio = (valori: readonly (number | null)[], da: number) => {
  const [a, b] = [valori.at(da), valori.at(-1)];
  return a && b !== null && b !== undefined ? conSegno(variazione(a, b)) : "non calcolabile";
};

export default function EdiliziaPage() {
  const view = getEdiliziaView();
  const { anni, volumi, settori, fonte } = view;
  const [primo, ultimo] = [anni[0], anni.at(-1)!];
  const picco = view.abitazioni.reduce<number>((m, v, i) => ((v ?? 0) > (view.abitazioni[m] ?? 0) ? i : m), 0);
  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Quanto si costruisce in Italia</h1>
        <p>I permessi di costruire dal {primo} al {ultimo}: le nuove case, quanto sono grandi, i capannoni, i negozi e gli ampliamenti.</p>
      </header>
      <dl className="stat-strip">
        <div><dt>Nuove abitazioni {ultimo}</dt><dd data-testid="edilizia-abitazioni">{scrivi(view.abitazioni.at(-1)!)}</dd><span className="stat-note">{cambio(view.abitazioni, -2)} sul {ultimo - 1}</span></div>
        <div><dt>Edifici residenziali</dt><dd>{scrivi(view.fabbricati.at(-1)!)}</dd><span className="stat-note">{cambio(view.fabbricati, -2)} sul {ultimo - 1}</span></div>
        <div><dt>Casa media</dt><dd>{scrivi(view.superficieMedia.at(-1)!, (n) => `${numero(n)} m²`)}</dd><span className="stat-note">superficie utile per abitazione</span></div>
        <div><dt>Edifici non residenziali</dt><dd>{scrivi(view.totaleNonResidenziali.at(-1)!)}</dd><span className="stat-note">{cambio(view.totaleNonResidenziali, -2)} sul {ultimo - 1}</span></div>
      </dl>
      <Indice voci={[["case", "Nuove case"], ["dimensioni", "Dimensioni"], ["volumi", "Case e altri edifici"], ["settori", "Settori"], ["tabelle", "Tabelle"], ["metodo", "Fonti"]]} />

      <Sezione id="case" titolo="Le nuove case, anno per anno">
        <p>
          Nel {ultimo} i permessi riguardano {scrivi(view.abitazioni.at(-1)!)} abitazioni in edifici nuovi, contro {scrivi(view.abitazioni[0])} del {primo}.
          Il numero più alto è del {anni[picco]}, con {scrivi(view.abitazioni[picco])}. Altre {scrivi(view.abitazioniDaAmpliamenti.at(-1)!)} abitazioni nascono dall&apos;ampliamento di edifici che esistono già.
        </p>
        <Andamento etichetta="Abitazioni in edifici nuovi" scrivi={numero} cifra={(n) => uno(n / 1000)} punti={anni.map((a, i) => ({ id: String(a), nome: String(a), sotto: String(a), valore: view.abitazioni[i] }))} />
        <p className={dossier.nota}>Migliaia di abitazioni.</p>
      </Sezione>

      <Sezione id="dimensioni" titolo="Come sono le case nuove">
        <Griglia>
          <Serie titolo="Superficie utile" cifra={scrivi(view.superficieMedia.at(-1)!, (n) => `${uno(n)} m²`)} nota={`per abitazione, ${ultimo}`} anni={anni} valori={view.superficieMedia} formato={(n) => `${uno(n)} m²`} />
          <Serie titolo="Stanze" cifra={scrivi(view.stanzeMedie.at(-1)!, uno)} nota={`per abitazione, ${ultimo}`} anni={anni} valori={view.stanzeMedie} formato={uno} />
          <Serie titolo="Abitazioni in ogni edificio" cifra={scrivi(view.abitazioniPerFabbricato.at(-1)!, uno)} nota={`in media, ${ultimo}`} anni={anni} valori={view.abitazioniPerFabbricato} formato={uno} />
        </Griglia>
        <p className={dossier.nota}>Medie calcolate dai totali ISTAT. Ogni grafico ha la propria scala e parte da zero. Gli accessori interni, come i bagni, sono contati a parte.</p>
      </Sezione>

      <Sezione id="volumi" titolo="Case e altri edifici, nuovi e ampliati">
        <p>Il volume misura quanto spazio si costruisce e permette di confrontare una casa con un capannone. Le barre mostrano il {ultimo}, in milioni di metri cubi.</p>
        <Righe larghi etichetta={`Volume autorizzato nel ${ultimo}`} righe={volumi.map((v) => ({ id: v.id, nome: v.nome, valore: v.valori.at(-1)!, testo: scrivi(v.valori.at(-1)!, (n) => uno(n / 1e6)) }))} />
        <h3>Dal {primo} al {ultimo}</h3>
        <Griglia colonne={4}>
          {volumi.map((v) => <Serie key={v.id} titolo={v.nome} cifra={cambio(v.valori, 0)} nota={`dal ${primo}`} anni={anni} valori={v.valori} formato={milioni} />)}
        </Griglia>
        <p className={dossier.nota}>Ogni grafico ha la propria scala e parte da zero.</p>
      </Sezione>

      <Sezione id="settori" titolo="Per quali attività si costruisce">
        <p>Edifici nuovi non residenziali autorizzati nel {ultimo}: quanti sono e quanto spazio occupano.</p>
        <div className={dossier.due}>
          <div>
            <h4>Numero di edifici</h4>
            <Righe etichetta={`Edifici non residenziali nel ${ultimo}`} righe={settori.map((s) => ({ id: s.id, nome: s.nome, valore: s.fabbricati.at(-1)!, testo: scrivi(s.fabbricati.at(-1)!) }))} />
          </div>
          <div>
            <h4>Milioni di metri cubi</h4>
            <Righe etichetta={`Volume degli edifici non residenziali nel ${ultimo}`} righe={settori.map((s) => ({ id: s.id, nome: s.nome, valore: s.volume.at(-1)!, testo: scrivi(s.volume.at(-1)!, (n) => uno(n / 1e6)) }))} />
          </div>
        </div>
        <h3>Il volume di ogni settore nel tempo</h3>
        <Griglia colonne={4}>
          {settori.map((s) => <Serie key={s.id} titolo={s.nome} cifra={cambio(s.volume, 0)} nota={`dal ${primo}`} anni={anni} valori={s.volume} formato={milioni} />)}
        </Griglia>
        <p className={dossier.nota}>Ogni grafico ha la propria scala e parte da zero. Pochi progetti molto grandi bastano a far salire un singolo anno.</p>
      </Sezione>

      <Sezione id="tabelle" titolo="Tutti i numeri">
        <Tabella
          titolo="Nuovi edifici residenziali" etichetta="Nuovi edifici residenziali per anno"
          colonne={["Anno", "Edifici", "Volume, m³", "Superficie totale, m²", "Abitazioni", "Superficie utile, m²", "Stanze", "Accessori interni"]}
          righe={anni.map((a, i) => [String(a), scrivi(view.fabbricati[i]), scrivi(volumi[0].valori[i]), scrivi(volumi[0].superfici[i]), scrivi(view.abitazioni[i]), scrivi(view.superficie[i]), scrivi(view.stanze[i]), scrivi(view.accessori[i])]).reverse()}
        />
        <Tabella
          titolo="Ampliamenti" etichetta="Ampliamenti di edifici per anno"
          colonne={["Anno", "Abitazioni aggiunte", "Volume residenziale, m³", "Superficie residenziale, m²", "Volume non residenziale, m³", "Superficie non residenziale, m²"]}
          righe={anni.map((a, i) => [String(a), scrivi(view.abitazioniDaAmpliamenti[i]), scrivi(volumi[1].valori[i]), scrivi(volumi[1].superfici[i]), scrivi(volumi[3].valori[i]), scrivi(volumi[3].superfici[i])]).reverse()}
        />
        <Tabella
          titolo="Nuovi edifici non residenziali: quanti sono" etichetta="Numero di nuovi edifici non residenziali per settore e anno"
          colonne={["Anno", ...settori.map((s) => s.nome), "Totale"]}
          righe={anni.map((a, i) => [String(a), ...settori.map((s) => scrivi(s.fabbricati[i])), scrivi(view.totaleNonResidenziali[i])]).reverse()}
        />
        <Tabella
          titolo="Nuovi edifici non residenziali: volume" etichetta="Volume dei nuovi edifici non residenziali per settore e anno, in metri cubi"
          colonne={["Anno", ...settori.map((s) => `${s.nome}, m³`), "Totale, m³"]}
          righe={anni.map((a, i) => [String(a), ...settori.map((s) => scrivi(s.volume[i])), scrivi(volumi[2].valori[i])]).reverse()}
        />
        <Tabella
          titolo="Ampliamenti non residenziali: volume" etichetta="Volume degli ampliamenti non residenziali per settore e anno, in metri cubi"
          colonne={["Anno", ...settori.map((s) => `${s.nome}, m³`), "Totale, m³"]}
          righe={anni.map((a, i) => [String(a), ...settori.map((s) => scrivi(s.ampliamenti[i])), scrivi(volumi[3].valori[i])]).reverse()}
        />
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i numeri">
        <p>
          Il dato conta le costruzioni autorizzate dai Comuni. Il cantiere può aprire più tardi, oppure non aprire.
          Dal 2020 l&apos;ISTAT stima in modo diverso i dati che mancano: i confronti con gli anni precedenti vanno letti con cautela.
        </p>
        <p>Scuole, strade e ospedali costruiti con soldi pubblici sono nella pagina <Link href="/opere" prefetch={false}>Opere pubbliche</Link>.</p>
        <Fonti
          aggiornato={fonte.checkedAt}
          fonti={[
            { id: "istat", nome: "Statistiche sui permessi di costruire", ente: "ISTAT", url: fonte.landingUrl, periodo: `${primo}-${ultimo}` },
            { id: "tavole", nome: "Tavole complete da scaricare", ente: "ISTAT", url: fonte.url, periodo: "file compresso" },
          ]}
        />
        <p className={dossier.nota}><a href="/api/edilizia/permessi-costruire">Scarica i dati</a>.</p>
      </Sezione>
    </main>
  );
}
