import Link from "next/link";

import { Colonne } from "@/components/dossier/colonne";
import dossier from "@/components/dossier/dossier.module.css";
import { importo, miliardi, numero, pct, uno } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { aifaSpesaConsumiData, aifaSpesaConsumiMetadata } from "@/lib/aifa-spesa-consumi-snapshot";
import { displayEntityName } from "@/lib/entity-display-name";
import { getEurostatShaHealthPanel } from "@/lib/eurostat-sha-health-snapshot";
import { longDate } from "@/lib/format";
import { getHealthPublicSpendingView } from "@/lib/health-public-spending";
import { istatBesSaluteData } from "@/lib/istat-bes-salute-snapshot";
import { publicPageMetadata } from "@/lib/page-metadata";
import { getHospitalBeds } from "@/lib/salute-hospital-beds";
import { perAbitante, type Regione } from "@/lib/sanita";
import { loadSanita, loadSanitaServizi } from "@/lib/sanita-store";
import { ssnCceSnapshot as conti } from "@/lib/ssn-cce-snapshot";

import { Anni, type VoceSpesa } from "./anni";
import { CercaEnti } from "./cerca-enti";
import { Europa } from "./europa";
import styles from "./sanita.module.css";
import { Dipendenze, Ospedali } from "./servizi";
import { Territori, type Indicatore } from "./territori";

// Static page: the data are read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

export const metadata = publicPageMetadata({
  path: "/spese/sanita",
  image: "/og/sanita.jpg",
  title: "Quanto spendiamo per la sanità, Regione per Regione",
  description:
    "Spesa sanitaria pubblica 2016-2025, conti delle Regioni, spesa dei cittadini, liste d'attesa, qualità degli ospedali, medici, posti letto, farmaci e confronto con l'Europa.",
  alternates: { canonical: "/spese/sanita" },
});

const SEZIONI = [
  ["anni", "Dieci anni"], ["regioni", "Regioni"], ["disavanzi", "Conti in perdita"], ["cittadini", "Spesa dei cittadini"], ["attese", "Attese e rinunce"],
  ["ospedali", "Qualità degli ospedali"], ["personale", "Medici e posti letto"], ["farmaci", "Farmaci"], ["dipendenze", "Dipendenze"], ["europa", "Europa"], ["enti", "Conti di ASL e ospedali"], ["metodo", "Fonti"],
] as const;

const ANNO_ENTI = 2024;
const EROGATORI: Readonly<Record<string, string>> = {
  farmacie: "Farmacie", autorizzate: "Strutture private autorizzate", accreditate: "Strutture private accreditate", dentisti: "Dentisti", medici: "Medici",
  pubbliche: "Ospedali e ambulatori pubblici", ottici: "Ottici", altro: "Psicologi, fisioterapisti, parafarmacie e altri",
};
/** Reader-friendly names of the largest drug groups, checked against the source name. */
const FARMACI: Readonly<Record<string, readonly [string, RegExp]>> = {
  L01: ["Antitumorali", /ANTINEOPLASTIC/u], L04: ["Immunosoppressori", /IMMUNOSOPPRESS/u], A10: ["Diabete", /DIABETE/u], B01: ["Anticoagulanti e antitrombotici", /ANTITROMBOTIC/u],
  J05: ["Antivirali", /ANTIVIRAL/u], J07: ["Vaccini", /VACCIN/u], B02: ["Antiemorragici", /ANTIEMORRAGIC/u], C10: ["Colesterolo", /MODIFICATRICI DEI LIPIDI|LIPID/u],
  C09: ["Pressione, sistema renina-angiotensina", /RENINA/u], R03: ["Asma e malattie delle vie respiratorie", /RESPIRATOR/u], A02: ["Acidità di stomaco", /ACIDITA/u], J01: ["Antibiotici", /ANTIBATTERIC/u],
};

const due = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const quota = (parte: number, totale: number) => (100 * parte) / totale;
const ultimo = <T,>(serie: readonly T[]): T => serie[serie.length - 1];

export default function SanitaPage() {
  const d = loadSanita();
  const servizi = loadSanitaServizi();
  const u = d.anni.length - 1;
  const [primo, anno] = [d.anni[0], d.anni[u]];
  const n = d.nazionale;
  const abitanti = n.popolazione[u];
  const pil = (i: number) => quota(n.spesa[i], n.pil[i]);

  const paga = getEurostatShaHealthPanel(anno);
  const schema = (s: string) => paga.rows.find((r) => r.scheme === s)!.amountCents;
  const chi = [["pubblica", "Spesa pubblica", schema("HF1")], ["famiglie", "Famiglie", schema("HF3")], ["assicurazioni", "Assicurazioni, fondi e imprese", schema("HF2")]] as const;

  const voci: VoceSpesa[] = [
    { id: "beniServizi", nome: "Beni e servizi", spiega: "Farmaci usati in ospedale, dispositivi, pulizie, manutenzioni.", valori: d.componenti.beniServizi },
    { id: "personale", nome: "Personale dipendente", spiega: "Stipendi e contributi.", valori: d.componenti.personale },
    { id: "privati", nome: "Prestazioni acquistate dai privati", spiega: "Ricoveri, visite, esami e assistenza in strutture convenzionate.", valori: d.componenti.privati },
    { id: "farmacie", nome: "Farmaci in farmacia", spiega: "Medicinali rimborsati alle farmacie.", valori: d.componenti.farmacie },
    { id: "medicinaBase", nome: "Medici di famiglia e pediatri", spiega: "Assistenza di base in convenzione.", valori: d.componenti.medicinaBase },
    { id: "altro", nome: "Altre spese", spiega: "Le voci residue del conto.", valori: d.componenti.altro },
  ];

  const evitabile = (codice: string) => istatBesSaluteData.observations.find((o) => o.indicator === "01SAL020" && o.sex === "T" && o.year === 2022 && o.territory === codice)?.valueTenths ?? null;
  // Istat BES keeps the previous NUTS codes, and gives Trento and Bolzano as provinces.
  const bes = (id: string) => (id === "ITH1" ? "ITD10" : id === "ITH2" ? "ITD20" : id.replace(/^ITH/u, "ITD").replace(/^ITI/u, "ITE"));
  const aPersona = (f: (r: Regione) => number) => d.regioni.map((r) => perAbitante(f(r), r.popolazione[u]));
  const i24 = d.anni.indexOf(ultimo(d.anniDotazione));
  const suMille = (campo: "letti" | "medici") => ({ valori: d.regioni.map((r) => (ultimo(r[campo]) === null ? null : (1000 * ultimo(r[campo])!) / r.popolazione[i24])), italia: (1000 * ultimo(d.dotazione[campo])) / n.popolazione[i24] });
  const nazionale = (cents: number) => perAbitante(cents, abitanti);
  const indicatori: Indicatore[] = [
    { id: "spesa", gruppo: "Soldi", nome: "Spesa pubblica", unita: "€", cifre: 0, nota: `Spesa sanitaria corrente per abitante dai conti delle aziende sanitarie, ${anno}. Non tiene conto dell'età degli abitanti né di chi si cura in un'altra Regione.`, valori: aPersona((r) => r.spesa[u]), italia: nazionale(d.italia.spesa[u]) },
    { id: "risultato", gruppo: "Soldi", nome: "Avanzo o perdita", unita: "€", cifre: 0, saldo: true, nota: `Risultato dei conti sanitari per abitante, ${anno}, prima delle coperture. Le autonomie speciali possono coprire la differenza con risorse proprie.`, valori: aPersona((r) => r.risultato[u]), italia: nazionale(d.italia.risultato[u]) },
    { id: "privati", gruppo: "Soldi", nome: "Acquisti dai privati", unita: "%", cifre: 1, nota: `Quota della spesa pubblica che va a strutture private convenzionate per ricoveri, visite, esami e assistenza, ${anno}.`, valori: d.regioni.map((r) => quota(r.privati[u], r.spesa[u])), italia: quota(d.italia.privati[u], d.italia.spesa[u]) },
    { id: "cittadini", gruppo: "Soldi", nome: "Spesa dei cittadini", unita: "€", cifre: 0, nota: `Spese sanitarie per abitante comunicate per la dichiarazione dei redditi, ticket compresi, ${anno}.`, valori: aPersona((r) => r.cittadini[u]), italia: nazionale(d.cittadini.totale[u]) },
    { id: "medici", gruppo: "Servizi", nome: "Medici", unita: "ogni mille abitanti", cifre: 1, nota: `Medici in attività, pubblici e privati, ${ultimo(d.anniDotazione)}.`, ...suMille("medici") },
    { id: "letti", gruppo: "Servizi", nome: "Posti letto", unita: "ogni mille abitanti", cifre: 1, nota: `Posti letto in ospedale, ${ultimo(d.anniDotazione)}.`, ...suMille("letti") },
    { id: "rinunce", gruppo: "Servizi", nome: "Rinunce alle visite", unita: "%", cifre: 1, nota: `Persone dai 16 anni che hanno rinunciato a una visita per costo, attesa o distanza, ${ultimo(d.anniRinunceRegioni)}. È un'indagine a campione: nelle Regioni piccole il dato oscilla.`, valori: d.regioni.map((r) => ultimo(r.rinunce)), italia: ultimo(d.rinunce.italiaTutti) },
    { id: "vita", gruppo: "Salute", nome: "Speranza di vita", unita: "anni", cifre: 1, nota: `Speranza di vita alla nascita, ${ultimo(d.anniVita)}.`, valori: d.regioni.map((r) => ultimo(r.vita)), italia: ultimo(d.vita) },
    { id: "evitabile", gruppo: "Salute", nome: "Mortalità evitabile", unita: "ogni 10 mila", cifre: 1, nota: "Morti prima dei 75 anni per cause che prevenzione e cure possono in gran parte evitare, 2022. Tassi corretti per l'età.", valori: d.regioni.map((r) => { const v = evitabile(bes(r.id)); return v === null ? null : v / 10; }), italia: evitabile("IT")! / 10 },
  ];
  const territori = d.regioni.map((r) => ({ mappa: r.mappa, nome: r.nome, spesa: r.spesa.map((v, i) => perAbitante(v, r.popolazione[i])) }));

  const inPerdita = d.anni.map((_, i) => d.regioni.filter((r) => tono(perAbitante(r.risultato[i], r.popolazione[i])) < 3).length);
  const perdite = [...d.regioni].sort((a, b) => a.risultato[u] - b.risultato[u]);
  const maiInPerdita = d.regioni.filter((r) => r.risultato.every((v, i) => tono(perAbitante(v, r.popolazione[i])) >= 3)).map((r) => r.nome);
  const sommaPrivati = d.cittadini.totale;
  const erogatori = Object.entries(d.cittadini.voci).sort(([a, x], [b, y]) => (a === "altro" ? 1 : b === "altro" ? -1 : y[u] - x[u]));
  const ticket = [
    ["Ticket su visite ed esami", d.anni.map((_, i) => d.ticket.specialisticaTicket[i] + d.ticket.specialisticaQuota[i])],
    ["Ticket sui farmaci", d.ticket.farmaciTicket],
    ["Differenza di prezzo con il generico", d.ticket.farmaciDifferenza],
  ] as const;

  const annoFarmaci = aifaSpesaConsumiData.period.to;
  const farmaci = (campo: "traceabilitySpendCents" | "convenzionataSpendCents") => {
    const gruppi = new Map<string, number>();
    let totale = 0;
    for (const o of aifaSpesaConsumiData.observations) {
      if (o.year !== annoFarmaci) continue;
      gruppi.set(o.atc2, (gruppi.get(o.atc2) ?? 0) + (o[campo] ?? 0));
      totale += o[campo] ?? 0;
    }
    const voci6 = [...gruppi].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([codice, valore]) => {
      const nome = FARMACI[codice];
      const etichetta = aifaSpesaConsumiData.atc2.find((a) => a.code === codice)!.label;
      if (!nome?.[1].test(etichetta)) throw new Error(`Sanità: gruppo di farmaci senza nome, ${codice} ${etichetta}`);
      return { codice, nome: nome[0], valore };
    });
    return { totale, voci: voci6 };
  };
  const canali = [
    { id: "ospedali", nome: "Comprati da ospedali e ASL", nota: "Farmaci usati in ospedale o consegnati ai pazienti dalle strutture pubbliche, con l'IVA.", ...farmaci("traceabilitySpendCents") },
    { id: "farmacie", nome: "Rimborsati in farmacia", nota: "Prezzo al pubblico delle ricette, compresi ticket e sconti.", ...farmaci("convenzionataSpendCents") },
  ];

  const italia = d.europa.paesi.find((p) => p.id === "IT")!;
  const media = d.europa.paesi.find((p) => p.id === "EU27_2020")!;
  const enti = [...conti.entities].filter((e) => !e.missing.productionCosts).sort((a, b) => b.values.productionCosts - a.values.productionCosts).slice(0, 5)
    .map((e) => ({ id: e.id, nome: displayEntityName(e.name), regione: e.region, v: (["productionCosts", "personnelCost", "purchasedServices", "healthcareWorkServices"] as const).map((k) => (e.missing[k] ? null : e.values[k])) }));
  const cofog = getHealthPublicSpendingView();
  const letti = getHospitalBeds();
  const prostata = d.attese.interventi.find((x) => x.id === "prostata")!;
  const interventi = [...d.attese.interventi].sort((a, b) => ultimo(b.oltre3mesi)! - ultimo(a.oltre3mesi)!);
  const r = d.rinunce;

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <div className="page-intro">
        <h1>Quanto spendiamo per la sanità</h1>
        <p>
          Dove vanno i soldi del Servizio sanitario nazionale, quali Regioni chiudono i conti in perdita, quanto pagano di tasca propria i cittadini,
          quanto si aspetta per un intervento e come curano gli ospedali.
        </p>
      </div>

      <dl className="stat-strip">
        <div><dt>Spesa pubblica {anno}</dt><dd>{miliardi(n.spesa[u])}</dd><span className="stat-note">{numero(nazionale(n.spesa[u]))} € per abitante</span></div>
        <div><dt>In rapporto al PIL</dt><dd>{due.format(pil(u))}%</dd><span className="stat-note">{due.format(pil(0))}% nel {primo}</span></div>
        <div><dt>Conti delle Regioni</dt><dd>−{uno(Math.abs(d.italia.risultato[u]) / 1e11)} miliardi</dd><span className="stat-note">{inPerdita[u]} territori su 21 in perdita nel {anno}</span></div>
        <div><dt>Pagati dalle famiglie</dt><dd>{miliardi(schema("HF3"))}</dd><span className="stat-note">{pct(schema("HF3"), schema("TOT_HF"))} di tutta la spesa sanitaria</span></div>
      </dl>

      <Indice voci={SEZIONI} />

      <Sezione id="anni" titolo="Dieci anni di spesa pubblica">
        <p>
          Dal {primo} al {anno} la spesa è salita da {uno(n.spesa[0] / 1e11)} a {miliardi(n.spesa[u])}. In rapporto al PIL è scesa dal {due.format(pil(0))}% al {due.format(pil(u))}%,
          dopo il {due.format(pil(4))}% del 2020, l&apos;anno della pandemia.
        </p>
        <Anni anni={d.anni} spesa={n.spesa} finanziamento={n.finanziamento} pil={n.pil} popolazione={n.popolazione} voci={voci} />
      </Sezione>

      <Sezione id="regioni" titolo="La sanità nelle Regioni">
        <p>Nove misure per 21 territori: 19 Regioni e le Province autonome di Trento e Bolzano. Scegli una misura, poi un territorio.</p>
        <Territori indicatori={indicatori} territori={territori} anni={d.anni} />
      </Sezione>

      <Sezione id="disavanzi" titolo="Chi chiude i conti in perdita">
        <p>
          La perdita complessiva è passata da {importo(-d.italia.risultato[0])} nel {primo} a {miliardi(-d.italia.risultato[u])} nel {anno}.
          I territori in perdita erano {inPerdita[0]}, ora sono {inPerdita[u]}. {elenco(maiInPerdita)} non hanno mai chiuso in rosso in questi dieci anni.
        </p>
        <div className="table-scroll" role="region" aria-label="Risultati dei conti sanitari per territorio e anno" tabIndex={0}>
          <table className={styles.calore} data-disavanzi>
            <caption>Milioni di euro. Il colore dipende dall&apos;importo per abitante.</caption>
            <thead><tr><th scope="col">Territorio</th>{d.anni.map((y) => <th key={y} scope="col">{y}</th>)}</tr></thead>
            <tbody>{perdite.map((x) => <tr key={x.id}><th scope="row">{x.nome}</th>{x.risultato.map((v, i) => <td key={i} data-tono={tono(perAbitante(v, x.popolazione[i]))}>{saldo(v)}</td>)}</tr>)}</tbody>
            <tfoot><tr><th scope="row">Italia</th>{d.italia.risultato.map((v, i) => <td key={i}>{saldo(v)}</td>)}</tr></tfoot>
          </table>
        </div>
        <ul className={styles.scala} aria-label="Colori della tabella" data-saldo="">
          {["perdita oltre 300 € per abitante", "da 100 a 300 €", "fino a 100 €", "in pareggio", "avanzo"].map((testo, k) => <li key={testo}><i data-classe={k} aria-hidden="true" />{testo}</li>)}
        </ul>
        <p className={dossier.nota}>
          Contiamo in pareggio chi è entro un euro per abitante. Risultati prima delle coperture; il {anno} usa i conti del quarto trimestre. Per Valle d&apos;Aosta, Bolzano, Trento, Friuli-Venezia Giulia e Sardegna il segno meno può non indicare un vero disavanzo:
          finanziano la sanità anche con risorse proprie, che possono coprire la differenza.
        </p>
      </Sezione>

      <Sezione id="cittadini" titolo="Quanto pagano i cittadini">
        <p>Nel {anno} la spesa sanitaria totale, pubblica e privata, è di {miliardi(schema("TOT_HF"))}. Le famiglie ne pagano direttamente {miliardi(schema("HF3"))}. Il dato è provvisorio.</p>
        <div className={styles.barraChi} role="img" aria-label={chi.map(([, nome, v]) => `${nome} ${pct(v, schema("TOT_HF"))}`).join(", ")}>{chi.map(([id, , v]) => <b key={id} data-chi={id} style={{ flexGrow: v }} />)}</div>
        <dl className={styles.chi}>{chi.map(([id, nome, v]) => <div key={id} data-chi={id}><dt>{nome}</dt><dd>{pct(v, schema("TOT_HF"))}</dd><small>{miliardi(v)}</small></div>)}</dl>
        <h3>Dove vanno i soldi dei cittadini</h3>
        <p>
          Farmacie, medici e strutture hanno comunicato per la dichiarazione dei redditi {miliardi(sommaPrivati[u])} di spese nel {anno}, ticket compresi: {numero(nazionale(sommaPrivati[u]))} € per abitante.
          Erano {miliardi(sommaPrivati[0])} nel {primo}.
        </p>
        <ul className={`${dossier.piccoli} ${styles.erogatori}`} data-erogatori>
          {erogatori.map(([id, serie]) => <li key={id}><h4>{EROGATORI[id]}</h4><p><strong>{importo(serie[u])}</strong><small>{importo(serie[0])} nel {primo}</small></p><Colonne anni={d.anni} valori={serie} nome={EROGATORI[id]} /></li>)}
        </ul>
        <p className={dossier.nota}>
          Dal 2019 comunicano i dati anche altre professioni, come fisioterapisti e logopedisti: una parte dell&apos;aumento dipende da questo. L&apos;altezza delle colonne si confronta solo dentro lo stesso riquadro.
          Eurostat e dichiarazione dei redditi misurano la spesa con criteri diversi, per questo i due totali non coincidono.
        </p>
        <h3>I ticket</h3>
        <div className={`${dossier.due} ${styles.tre}`}>
          {ticket.map(([nome, serie]) => <figure key={nome}><figcaption>{nome}</figcaption><p className={dossier.cifra}>{importo(serie[u])}</p><Colonne anni={d.anni} valori={serie} nome={nome} /></figure>)}
        </div>
        <p className={dossier.nota}>Chi sceglie un farmaco di marca paga la differenza rispetto al generico. I dati {anno} sui ticket sono ancora in verifica alla fonte.</p>
      </Sezione>

      <Sezione id="attese" titolo="Quanto si aspetta e chi rinuncia">
        <p>
          Quota di pazienti che nel {ultimo(d.attese.anni)} hanno aspettato più di tre mesi, dalla valutazione dello specialista all&apos;intervento.
          Per la prostata erano il {uno(prostata.oltre3mesi[0]!)}% nel {d.attese.anni[0]}, ora sono il {uno(ultimo(prostata.oltre3mesi)!)}%.
        </p>
        <ul className={dossier.piccoli} data-attese>
          {interventi.map((x) => (
            <li key={x.id}><h4>{x.nome}</h4><p><strong>{uno(ultimo(x.oltre3mesi)!)}%</strong><small>metà dei pazienti aspetta più di {numero(ultimo(x.mediana)!)} giorni</small></p>
              <Colonne anni={d.attese.anni} valori={x.oltre3mesi} nome={`${x.nome}, pazienti in attesa oltre tre mesi`} formato={(v) => `${uno(v)}%`} /></li>
          ))}
        </ul>
        <p className={dossier.nota}>I dati riguardano gli interventi chirurgici. Per visite ed esami non abbiamo trovato una serie nazionale scaricabile.</p>
        <h3>Chi rinuncia a una visita</h3>
        <p>Nel {ultimo(r.anni)} il {uno(ultimo(r.italiaTutti))}% delle persone dai 16 anni ha rinunciato a una visita medica perché costava troppo, l&apos;attesa era lunga o il medico era lontano.</p>
        <div className={dossier.due}>
          <figure data-rinunce>
            <figcaption>Per reddito, {ultimo(r.anni)}</figcaption>
            <ul className={styles.coppie}>
              {([["Il 20% più povero", r.italiaPoveri, r.uePoveri], ["Tutti", r.italiaTutti, r.ueTutti], ["Il 20% più ricco", r.italiaRicchi, r.ueRicchi]] as const).map(([nome, it, ue]) => (
                <li key={nome}><h4>{nome}</h4>{([["Italia", it], ["Media Ue", ue]] as const).map(([paese, s]) => <p key={paese} data-paese={paese}><span>{paese}</span><i aria-hidden="true"><b style={{ width: `${(100 * ultimo(s)) / ultimo(r.italiaPoveri)}%` }} /></i><strong>{uno(ultimo(s))}%</strong></p>)}</li>
              ))}
            </ul>
          </figure>
          <figure className={styles.motivi}>
            <figcaption>Il motivo, in Italia</figcaption>
            {([["Costo", r.costo], ["Lista d'attesa", r.attesa]] as const).map(([nome, s]) => <div key={nome}><p><span>{nome}</span><strong>{uno(ultimo(s))}%</strong></p><Colonne anni={r.anni} valori={s} nome={`Rinunce, motivo: ${nome.toLowerCase()}`} formato={(v) => `${uno(v)}%`} /></div>)}
          </figure>
        </div>
        <p className={dossier.nota}>Indagine europea a campione su redditi e condizioni di vita. Per l&apos;Italia manca il 2020.</p>
      </Sezione>

      <Ospedali d={servizi} regioni={d.regioni} />

      <Sezione id="personale" titolo="Medici, infermieri e posti letto">
        <div className={dossier.due}>
          <figure>
            <figcaption>Posti letto in ospedale, {ultimo(d.anniDotazione)}</figcaption>
            <p className={dossier.cifra}>{numero(ultimo(d.dotazione.letti))}</p>
            <Colonne anni={d.anniDotazione} valori={d.dotazione.letti} nome="Posti letto" formato={numero} />
            <p className={dossier.nota}>Erano {numero(d.dotazione.letti[0])} nel {d.anniDotazione[0]}.</p>
          </figure>
          <figure data-organico>
            <figcaption>Medici e infermieri in attività ogni mille abitanti</figcaption>
            <ul className={styles.coppie}>
              {([["Medici", "medici"], ["Infermieri", "infermieri"]] as const).map(([nome, campo]) => (
                <li key={campo}><h4>{nome}</h4>{[...d.organico].sort((a, b) => b[campo] - a[campo]).map((p) => <p key={p.id} data-paese={p.nome}><span>{p.nome}</span><i aria-hidden="true"><b style={{ width: `${(100 * p[campo]) / Math.max(...d.organico.map((o) => o.infermieri))}%` }} /></i><strong>{uno(p[campo] / 100)}</strong></p>)}</li>
              ))}
            </ul>
            <p className={dossier.nota}>Dati 2024; per gli infermieri francesi 2023. Pubblico e privato insieme.</p>
          </figure>
        </div>
        <details className="data-details" id="posti-letto">
          <summary>Posti letto per tipo di ricovero, 1° gennaio 2023</summary>
          <div className="table-scroll" role="region" aria-label="Posti letto per territorio al 1° gennaio 2023" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Territorio</th><th scope="col" className="num">Acuti</th><th scope="col" className="num">Riabilitazione</th><th scope="col" className="num">Lungodegenza</th><th scope="col" className="num">Totale</th></tr></thead>
              <tbody>{letti.regions.map((x) => <tr key={x.code}><th scope="row">{x.name}</th><td className="num">{numero(x.acute)}</td><td className="num">{numero(x.rehabilitation)}</td><td className="num">{numero(x.longTerm)}</td><td className="num">{numero(x.total)}</td></tr>)}</tbody>
              <tfoot><tr><th scope="row">Italia</th>{(["acute", "rehabilitation", "longTerm", "total"] as const).map((k) => <td key={k} className="num">{numero(letti.regions.reduce((t, x) => t + x[k], 0))}</td>)}</tr></tfoot>
            </table>
          </div>
          <p className={dossier.nota}>Fonte: Ministero della Salute, strutture pubbliche e private accreditate. Il totale comprende 19.676 posti di day hospital e day surgery e segue una definizione diversa dal dato Eurostat qui sopra. <Link href={`/dati/${letti.dataset.id}`}>Tutte le righe per disciplina</Link>.</p>
        </details>
      </Sezione>

      <Sezione id="farmaci" titolo="I farmaci che costano di più">
        <div className={dossier.due}>
          {canali.map((c) => (
            <figure key={c.id} data-farmaci={c.id}>
              <figcaption>{c.nome}, {annoFarmaci}</figcaption>
              <p className={dossier.cifra}>{miliardi(c.totale)}</p>
              <ol className={dossier.barre}>{c.voci.map((v) => <li key={v.codice}><span>{v.nome}</span><strong>{importo(v.valore)}</strong><i aria-hidden="true"><b style={{ width: `${(100 * v.valore) / canali[0].voci[0].valore}%` }} /></i></li>)}</ol>
              <p className={dossier.nota}>{c.nota}</p>
            </figure>
          ))}
        </div>
        <p className={dossier.nota}>
          Importi prima dei rimborsi che le aziende farmaceutiche restituiscono allo Stato. I due totali seguono regole diverse e non si sommano.
          Fonte: <a href={aifaSpesaConsumiMetadata.source.landingUrl} className="link-external" target="_blank" rel="noreferrer">AIFA, dati aperti su spesa e consumi</a>.
        </p>
      </Sezione>

      <Dipendenze d={servizi} regioni={d.regioni} popolazione={ultimo(n.popolazione)} />

      <Sezione id="europa" titolo="L'Italia e il resto d'Europa">
        <p>
          Nel {d.europa.anno} la spesa pubblica italiana per la sanità vale il {uno(italia.pil)}% del PIL, contro una media Ue del {uno(media.pil)}%.
          Le famiglie italiane pagano direttamente il {uno(italia.famiglie)}% della spesa totale, contro il {uno(media.famiglie)}%.
        </p>
        <Europa anno={d.europa.anno} paesi={d.europa.paesi} />
      </Sezione>

      <Sezione id="enti" titolo="Quanto costano la tua ASL e il tuo ospedale">
        <p>
          I costi {ANNO_ENTI} di {numero(conti.detailCoverage.entityCount)} enti sanitari pubblici. &quot;Lavoro esterno&quot; comprende consulenze, collaborazioni e personale interinale:
          in tutta Italia sono {miliardi(conti.national.values.healthcareWorkServices)}. I servizi acquistati comprendono quelli di altri ospedali, pubblici e privati.
        </p>
        <CercaEnti esempi={enti} regioni={[...new Set(conti.entities.map((e) => e.region))].sort((a, b) => a.localeCompare(b, "it"))} totale={conti.detailCoverage.entityCount} />
        <ul className={styles.altri}>
          <li><Link href="/spese/sanita/dispositivi" prefetch={false}>Dispositivi medici</Link><small>Che cosa comprano le aziende sanitarie, 2018-2021</small></li>
          <li><Link href="/spese/sanita/storico" prefetch={false}>Costi degli enti dal 2012</Link><small>Personale, servizi e costi totali fino al 2024</small></li>
          <li><Link href="/enti?q=ASL" prefetch={false}>Pagamenti delle ASL</Link><small>Uscite di cassa dal 2024 al 2026</small></li>
          <li><Link href="/comuni/mappa" prefetch={false}>Mappa dei Comuni</Link><small>Gli altri dati del tuo territorio</small></li>
        </ul>
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i numeri">
        <p>La spesa pubblica per la sanità si misura in più modi. Le cifre sono vicine ma non uguali, e non vanno sommate.</p>
        <div className="table-scroll" role="region" aria-label="Misure della spesa sanitaria pubblica" tabIndex={0}>
          <table className={`table ${styles.misure}`}>
            <thead><tr><th scope="col">Misura</th><th scope="col">Importo</th><th scope="col">Che cosa conta</th></tr></thead>
            <tbody>
              <tr><th scope="row">Contabilità nazionale</th><td>{miliardi(n.spesa[u])}<small>{anno}</small></td><td>La spesa corrente di tutte le amministrazioni. È la cifra usata nei documenti di bilancio e nella parte alta di questa pagina.</td></tr>
              <tr><th scope="row">Conti delle Regioni</th><td>{miliardi(d.italia.spesa[u])}<small>{anno}</small></td><td>I costi registrati dalle aziende sanitarie, senza ammortamenti. Li usiamo per confrontare i territori.</td></tr>
              <tr><th scope="row">Funzione Sanità, Eurostat</th><td>{miliardi(cofog.selected.amountCents)}<small>{cofog.selected.year}</small></td><td>Comprende anche gli investimenti. Permette il confronto con le altre funzioni dello Stato.</td></tr>
              <tr><th scope="row">Spesa sanitaria totale, Eurostat</th><td>{miliardi(schema("TOT_HF"))}<small>{anno}, provvisorio</small></td><td>Pubblica e privata insieme. Serve a sapere chi paga e a confrontare i paesi.</td></tr>
            </tbody>
          </table>
        </div>
        <p>
          Gli importi sono a prezzi correnti: una parte degli aumenti dipende dall&apos;inflazione. I medici per Regione hanno un cambio di metodo nel 2021, per questo mostriamo solo l&apos;ultimo anno.
        </p>
        <Fonti fonti={[...d.fonti, ...servizi.fonti]} aggiornato={d.aggiornato} />
        <p className={dossier.nota}>
          Altre fonti: Eurostat per chi paga la spesa in Italia, Istat per la mortalità evitabile, OpenBDAP per i conti dei singoli enti ({longDate(conti.source.dataObservedAt)}).
          {" "}<a href="/api/sanita/quadro">Scarica i dati della pagina</a>.
        </p>
      </Sezione>
    </main>
  );
}

const elenco = (nomi: readonly string[]) => new Intl.ListFormat("it").format(nomi);
const tono = (v: number) => (v < -300 ? 0 : v < -100 ? 1 : v < -1 ? 2 : v <= 1 ? 3 : 4);
const saldo = (cents: number) => new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" }).format(cents / 1e8).replace(/^-(?=0,0$)/u, "").replace("-", "−");
