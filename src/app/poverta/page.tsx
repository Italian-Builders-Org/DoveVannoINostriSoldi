import Link from "next/link";

import { Colonne } from "@/components/dossier/colonne";
import dossier from "@/components/dossier/dossier.module.css";
import { euro, numero, uno } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { Andamento, Righe, Tabella } from "@/components/economia/grafici";
import { RegionCrest, RegionCrestAttribution } from "@/components/region-crest";
import { publicPageMetadata } from "@/lib/page-metadata";
import { buildPovertaPageView, type PovertaFamilyView } from "@/lib/poverta-page";

import styles from "./poverta.module.css";

// Static page: the data are read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

export const metadata = publicPageMetadata({
  path: "/poverta",
  title: "Povertà in Italia: quante famiglie, dove e sotto quale soglia",
  description:
    "Famiglie e persone in povertà assoluta e relativa dal 2014 al 2024, regione per regione, le soglie mensili in euro e il rischio di povertà o esclusione sociale secondo Eurostat.",
});

const tasso = (n: number | null) => (n === null ? "non diffuso" : `${uno(n)}%`);
const soldi = (cents: number | null) => (cents === null ? "non pubblicata" : `${numero(cents / 100)} €`);
/** Counts come from the source in thousands. */
const persone = (migliaia: number | null) => (migliaia === null ? "non disponibile" : migliaia >= 1000 ? `${uno(migliaia / 1000)} milioni` : `${numero(migliaia)} mila`);

const luogo = (area: string) => `${area === "Isole" ? "nelle" : "nel"} ${area}`;

function TabellaFamiglia({ family }: Readonly<{ family: PovertaFamilyView }>) {
  return (
    <Tabella
      titolo="Tutti gli anni" etichetta={`${family.title} in Italia, per anno`}
      colonne={["Anno", "Famiglie", "Persone", "Famiglie, in migliaia", "Persone, in migliaia", "Distanza media dalla soglia"]}
      righe={family.series.map((p) => [String(p.year), tasso(p.households), tasso(p.individuals), p.householdsThousands === null ? "non disponibile" : numero(p.householdsThousands), p.individualsThousands === null ? "non disponibile" : numero(p.individualsThousands), tasso(p.intensity)]).reverse()}
    />
  );
}

function Territori({ family }: Readonly<{ family: PovertaFamilyView }>) {
  const ultimo = family.series.at(-1)!;
  return (
    <Righe
      etichetta={`Famiglie in ${family.title.toLowerCase()} nel ${family.latestYear}, per area`}
      righe={[...family.areas.map((a) => ({ id: a.code, nome: a.label, valore: a.households, testo: tasso(a.households) })), { id: "IT", nome: "Italia", valore: ultimo.households, testo: tasso(ultimo.households), scelto: true }]}
    />
  );
}

export default function PovertaPage() {
  const view = buildPovertaPageView();
  const [assoluta, relativa] = view.families;
  const { regioni, absoluteThreshold: soglia, relativeThreshold: sogliaRelativa, arope } = view;
  const [primo, ultimo] = [assoluta.series[0], assoluta.series.at(-1)!];
  const relativaUltimo = relativa.series.at(-1)!;
  const [aropePrimo, aropeUltimo] = [arope.rows[0], arope.rows.at(-1)!];
  const areaPiu = assoluta.areas.reduce((m, a) => ((a.households ?? 0) > (m.households ?? 0) ? a : m));
  const areaMeno = assoluta.areas.reduce((m, a) => ((a.households ?? Infinity) < (m.households ?? Infinity) ? a : m));
  const [sola, famiglia] = soglia.profili;
  const sotto = regioni.righe.filter((r) => r.valori.includes(null)).map((r) => r.label);

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Quante famiglie sono in povertà</h1>
        <p>Povertà assoluta e relativa dal {primo.year} al {ultimo.year}, le differenze fra i territori, le soglie in euro e il rischio di povertà o esclusione sociale.</p>
      </header>
      <dl className="stat-strip">
        <div><dt>Famiglie in povertà assoluta</dt><dd data-testid="poverta-famiglie">{tasso(ultimo.households)}</dd><span className="stat-note">{persone(ultimo.householdsThousands)}, {ultimo.year}</span></div>
        <div><dt>Persone in povertà assoluta</dt><dd>{tasso(ultimo.individuals)}</dd><span className="stat-note">{persone(ultimo.individualsThousands)}, {ultimo.year}</span></div>
        <div><dt>Famiglie in povertà relativa</dt><dd>{tasso(relativaUltimo.households)}</dd><span className="stat-note">{persone(relativaUltimo.householdsThousands)}, {relativaUltimo.year}</span></div>
        <div><dt>A rischio di povertà o esclusione</dt><dd>{tasso(aropeUltimo.rateTenths / 10)}</dd><span className="stat-note">{persone(aropeUltimo.personsThousands)} di persone, {aropeUltimo.year}</span></div>
      </dl>
      <Indice voci={[["assoluta", "Povertà assoluta"], ["territori", "Territori"], ["relativa", "Povertà relativa"], ["regioni", "Regioni"], ["soglie", "Soglie in euro"], ["rischio", "Rischio di povertà"], ["metodo", "Fonti"]]} />

      <Sezione id="assoluta" titolo="La povertà assoluta">
        <p>
          Una famiglia è in povertà assoluta quando la sua spesa mensile è più bassa del costo di un insieme di beni e servizi essenziali.
          Le persone in questa condizione erano {persone(primo.individualsThousands)} nel {primo.year} e {persone(ultimo.individualsThousands)} nel {ultimo.year}.
        </p>
        <Andamento etichetta="Persone in povertà assoluta" scrivi={(n) => `${uno(n)}%`} cifra={uno} punti={assoluta.series.map((p) => ({ id: String(p.year), nome: String(p.year), sotto: String(p.year), valore: p.individuals }))} />
        <p className={dossier.nota}>Persone in povertà assoluta ogni 100 residenti.</p>
        <p>In media le famiglie in povertà assoluta spendono il {tasso(ultimo.intensity)} in meno della soglia.</p>
        <TabellaFamiglia family={assoluta} />
      </Sezione>

      <Sezione id="territori" titolo="Dove è più diffusa">
        <p>La quota più alta di famiglie in povertà assoluta è {luogo(areaPiu.label)} ({tasso(areaPiu.households)}), la più bassa {luogo(areaMeno.label)} ({tasso(areaMeno.households)}).</p>
        <Territori family={assoluta} />
        <Tabella
          titolo="Numeri per area" etichetta={`Povertà assoluta e relativa per area nel ${assoluta.latestYear}`}
          colonne={["Area", "Povertà assoluta, famiglie", "Povertà assoluta, persone", "Famiglie, in migliaia", "Povertà relativa, famiglie", "Povertà relativa, persone"]}
          righe={assoluta.areas.map((a, i) => [a.label, tasso(a.households), tasso(a.individuals), a.householdsThousands === null ? "non disponibile" : numero(a.householdsThousands), tasso(relativa.areas[i].households), tasso(relativa.areas[i].individuals)])}
        />
        <p className={dossier.nota}>Percentuale di famiglie, {assoluta.latestYear}. Per la povertà assoluta l&apos;ISTAT non pubblica dati regionali o comunali.</p>
      </Sezione>

      <Sezione id="relativa" titolo="La povertà relativa">
        <p>
          Una famiglia è in povertà relativa quando spende meno di una soglia calcolata sulla spesa media delle famiglie italiane.
          Può rientrare anche nella povertà assoluta, quindi le due percentuali non si sommano.
        </p>
        <Andamento etichetta="Famiglie in povertà relativa" scrivi={(n) => `${uno(n)}%`} cifra={uno} punti={relativa.series.map((p) => ({ id: String(p.year), nome: String(p.year), sotto: String(p.year), valore: p.households }))} />
        <p className={dossier.nota}>Famiglie in povertà relativa ogni 100 famiglie.</p>
        <TabellaFamiglia family={relativa} />
      </Sezione>

      <Sezione id="regioni" titolo="La povertà relativa, regione per regione">
        <p>Famiglie in povertà relativa dal {regioni.anni[0]} al {regioni.anni.at(-1)}. A destra c&apos;è il dato del {regioni.anni.at(-1)}; in Italia è il {tasso(regioni.italia.at(-1)!)}.</p>
        <ol className={styles.regioni}>
          {regioni.righe.map((r) => (
            <li key={r.code} data-regione={r.code}>
              <span><RegionCrest regionCode={r.istat} decorative />{r.label}</span>
              <Colonne anni={regioni.anni} valori={r.valori} nome={r.label} formato={(n) => `${uno(n)}%`} />
              <strong>{tasso(r.valori.at(-1)!)}</strong>
            </li>
          ))}
        </ol>
        <p className={dossier.nota}>
          Regioni in ordine geografico, da nord a sud. Ogni grafico ha la propria scala. Sono stime da un&apos;indagine a campione: nelle regioni piccole possono cambiare molto da un anno all&apos;altro. Dove manca una colonna l&apos;ISTAT non ha diffuso il dato ({sotto.join(", ")}).
        </p>
        <Tabella
          titolo="Tutti gli anni, tutte le regioni" etichetta="Famiglie in povertà relativa per regione e anno, in percentuale"
          colonne={["Regione", ...regioni.anni.map(String)]}
          righe={[...regioni.righe.map((r) => [r.label, ...r.valori.map(tasso)]), ["Italia", ...regioni.italia.map(tasso)]]}
        />
        <RegionCrestAttribution />
      </Sezione>

      <Sezione id="soglie" titolo="Sotto quale spesa si è poveri">
        <p>La soglia della povertà assoluta cambia con la regione, la dimensione del comune e la composizione della famiglia. Qui sotto ci sono le spese mensili del {soglia.year} nei comuni fino a 50.000 abitanti.</p>
        <div className={dossier.due}>
          {[sola, famiglia].map((p) => (
            <div key={p.code} data-profilo={p.code}>
              <h4>{p.nome}</h4>
              <Righe etichetta={`Soglia mensile di povertà assoluta: ${p.nome}`} righe={p.righe.map((r) => ({ id: r.code, nome: r.label, valore: r.valori[0], testo: soldi(r.valori[0]) }))} />
            </div>
          ))}
        </div>
        {[sola, famiglia].map((p) => (
          <Tabella key={p.code} titolo={`${p.nome}: anche nelle città`} etichetta={`Soglia mensile per regione e tipo di comune: ${p.nome}`} colonne={["Regione", ...soglia.comuni.map((c) => c.nome)]} righe={p.righe.map((r) => [r.label, ...r.valori.map(soldi)])} />
        ))}
        <h3>La soglia della povertà relativa</h3>
        <p>È uguale in tutta Italia e dipende da quante persone vivono insieme. Spesa mensile del {sogliaRelativa.year}.</p>
        <Righe etichetta={`Soglia mensile di povertà relativa nel ${sogliaRelativa.year}`} righe={sogliaRelativa.rows.map((r) => ({ id: r.code, nome: r.label === "1" ? "1 persona" : `${r.label} persone`, valore: r.valueHundredths, testo: soldi(r.valueHundredths) }))} />
        <Tabella
          titolo="Soglie relative di tutti gli anni" etichetta="Soglia mensile di povertà relativa per anno e numero di persone"
          colonne={["Anno", ...sogliaRelativa.rows.map((r) => (r.label === "1" ? "1 persona" : `${r.label} persone`))]}
          righe={sogliaRelativa.serie.map((s) => [String(s.year), ...s.valori.map(euro)]).reverse()}
        />
        <p className={dossier.nota}>Manca il {sogliaRelativa.excludedYear}: i valori pubblicati dalla fonte per quell&apos;anno sono incoerenti con tutti gli altri.</p>
      </Sezione>

      <Sezione id="rischio" titolo="Il rischio di povertà o esclusione sociale">
        <p>
          È la misura usata nell&apos;Unione europea. Conta chi si trova in almeno una di queste condizioni: un reddito sotto il 60% di quello mediano, una grave deprivazione materiale e sociale, una famiglia in cui si lavora molto poco. Ogni persona è contata una volta sola.
          Dal {aropePrimo.year} al {aropeUltimo.year} si è passati da {persone(aropePrimo.personsThousands)} a {persone(aropeUltimo.personsThousands)} di persone.
        </p>
        <Andamento etichetta="Persone a rischio di povertà o esclusione sociale" scrivi={(n) => `${uno(n)}%`} cifra={uno} punti={arope.rows.map((r) => ({ id: String(r.year), nome: String(r.year), sotto: String(r.year), valore: r.rateTenths / 10 }))} />
        <p className={dossier.nota}>Persone a rischio ogni 100 residenti.</p>
        <Tabella titolo="Tutti gli anni" etichetta="Persone a rischio di povertà o esclusione sociale per anno" colonne={["Anno", "Quota", "Persone, in migliaia"]} righe={arope.rows.map((r) => [String(r.year), tasso(r.rateTenths / 10), numero(r.personsThousands)]).reverse()} />
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i numeri">
        <p>
          Le tre misure rispondono a domande diverse: quanto costa l&apos;essenziale, quanto si è lontani dalla spesa media, quanto pesano insieme reddito, lavoro e privazioni. Per questo danno percentuali diverse.
          Tutte vengono da indagini a campione e i dati ISTAT di questa pagina partono dal {primo.year}, quando comincia la serie attuale.
        </p>
        <p>Come si distribuiscono i redditi è nella pagina <Link href="/disuguaglianza" prefetch={false}>Disuguaglianza</Link>.</p>
        <Fonti
          aggiornato={[assoluta, relativa, regioni, soglia, sogliaRelativa, arope].map((v) => v.source.observedAt).sort().at(-1)}
          fonti={[
            { id: "assoluta", nome: "Povertà assoluta e relativa", ente: "ISTAT", url: assoluta.source.landingUrl, periodo: `${primo.year}-${ultimo.year}` },
            { id: "regioni", nome: "Povertà relativa per regione", ente: "ISTAT", url: regioni.source.landingUrl, periodo: `${regioni.anni[0]}-${regioni.anni.at(-1)}` },
            { id: "soglia-assoluta", nome: "Soglie di povertà assoluta", ente: "ISTAT", url: soglia.source.landingUrl, periodo: String(soglia.year) },
            { id: "soglia-relativa", nome: "Soglie di povertà relativa", ente: "ISTAT", url: sogliaRelativa.source.landingUrl, periodo: `${sogliaRelativa.serie[0].year}-${sogliaRelativa.year}` },
            { id: "rischio", nome: "Rischio di povertà o esclusione sociale", ente: "Eurostat", url: arope.source.landingUrl, periodo: `${aropePrimo.year}-${aropeUltimo.year}` },
          ]}
        />
        <p className={dossier.nota}>
          Scarica i dati: <a href={`/api/territori/poverta-regioni?anno=${regioni.anni.at(-1)}`}>regioni</a>, <a href={`/api/territori/poverta-soglia-assoluta?anno=${soglia.year}&tipologia=${soglia.householdTypology.code}&ampiezza=${soglia.municipalitySize.code}`}>soglie assolute</a>, <a href={`/api/territori/poverta-soglia-relativa?territorio=IT&anno=${sogliaRelativa.year}`}>soglie relative</a>, <a href={`/api/spese/arope?territorio=IT&anno=${arope.latestYear}`}>rischio di povertà</a>.
        </p>
      </Sezione>
    </main>
  );
}
