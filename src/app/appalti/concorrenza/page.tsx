import type { Metadata } from "next";
import Link from "next/link";

import {
  filterIndicatori,
  findIndicatore,
  formatIndicatoreValore,
  type AppaltiConcorrenzaData,
  type AppaltiConcorrenzaIndicatore,
} from "@/lib/appalti-concorrenza";
import { tryLoadAppaltiConcorrenza } from "@/lib/appalti-concorrenza-store";
import { integer, longDate } from "@/lib/format";

import { ScrollRegion } from "../scroll-region";
import styles from "./concorrenza.module.css";

const PAGE_PATH = "/appalti/concorrenza";

export const metadata: Metadata = {
  title: "Concorrenza nelle gare pubbliche",
  description:
    "Quanti operatori partecipano alle gare pubbliche in Italia: numeri dal rapporto ANAC gennaio-aprile 2026, dal Single Market Scoreboard 2024 e dagli avvisi TED sopra soglia UE.",
  alternates: { canonical: PAGE_PATH },
};

export const dynamic = "force-dynamic";

function cell(row: AppaltiConcorrenzaIndicatore | undefined): string {
  return row ? formatIndicatoreValore(row) : "n.d.";
}

function AnacHeadline({ data }: { data: AppaltiConcorrenzaData }) {
  const { indicatori: rows } = data;
  const periodo = "2026-Q1";
  const unico = findIndicatore(rows, {
    indicatore: "procedure_per_numero_partecipanti_quota",
    fonteId: "anac_rapporto_q1_2026",
    periodo,
    dimensione: "numero_partecipanti",
    categoria: "1",
  });
  const maxTre = findIndicatore(rows, {
    indicatore: "procedure_per_numero_partecipanti_quota_cumulata",
    fonteId: "anac_rapporto_q1_2026",
    periodo,
    dimensione: "numero_partecipanti",
    categoria: "3",
  });
  const media = findIndicatore(rows, {
    indicatore: "partecipanti_media",
    fonteId: "anac_rapporto_q1_2026",
    periodo,
    dimensione: "procedura",
    categoria: "Aperta",
  });
  const medianaGlobale = rows.find(
    (r) =>
      r.fonteId === "anac_rapporto_q1_2026" &&
      r.periodo === periodo &&
      r.indicatore === "partecipanti_mediana" &&
      r.dimensione === "procedura",
  );

  return (
    <div className={`stat-strip ${styles.stats}`} aria-label="Sintesi ANAC gennaio-aprile 2026">
      <div>
        <span className="stat-label">Un solo partecipante</span>
        <strong className="stat-value">{cell(unico)}</strong>
        <span className="stat-note">procedure con dati BDNCP, esclusi gli affidamenti diretti</span>
      </div>
      <div>
        <span className="stat-label">Al massimo tre partecipanti</span>
        <strong className="stat-value">{cell(maxTre)}</strong>
        <span className="stat-note">quota cumulata sulle stesse procedure</span>
      </div>
      <div>
        <span className="stat-label">Mediana partecipanti</span>
        <strong className="stat-value">{cell(medianaGlobale)}</strong>
        <span className="stat-note">per procedura, dove disponibile nel rapporto</span>
      </div>
      <div>
        <span className="stat-label">Media (procedure aperte)</span>
        <strong className="stat-value">{cell(media)}</strong>
        <span className="stat-note">operatori per procedura</span>
      </div>
    </div>
  );
}

function NaturaTable({ data }: { data: AppaltiConcorrenzaData }) {
  const periodo = "2026-Q1";
  const nature = ["Lavori", "Servizi", "Forniture"];
  return (
    <ScrollRegion className="table-scroll" role="region" aria-label="Partecipanti per tipo di contratto ANAC" tabIndex={0}>
      <p className={styles.tableHint}>Scorri la tabella verso destra se serve</p>
      <table className="table">
        <caption>ANAC, gennaio-aprile 2026: operatori per procedura per natura del contratto</caption>
        <thead>
          <tr>
            <th scope="col">Contratto</th>
            <th scope="col" className="num">Media</th>
            <th scope="col" className="num">Mediana</th>
          </tr>
        </thead>
        <tbody>
          {nature.map((natura) => {
            const media = findIndicatore(data.indicatori, {
              indicatore: "partecipanti_media",
              fonteId: "anac_rapporto_q1_2026",
              periodo,
              dimensione: "natura",
              categoria: natura,
            });
            const mediana = findIndicatore(data.indicatori, {
              indicatore: "partecipanti_mediana",
              fonteId: "anac_rapporto_q1_2026",
              periodo,
              dimensione: "natura",
              categoria: natura,
            });
            return (
              <tr key={natura}>
                <th scope="row">{natura}</th>
                <td className="num">{cell(media)}</td>
                <td className="num">{cell(mediana)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

function ScoreboardTable({ data }: { data: AppaltiConcorrenzaData }) {
  const rows = data.indicatori.filter((r) => r.fonteId === "sms_2024" && r.periodo === "2024");
  const labels: Array<{ indicatore: string; label: string }> = [
    { indicatore: "scoreboard_single_bidder", label: "Gare con una sola offerta" },
    { indicatore: "scoreboard_solo_prezzo", label: "Aggiudicate solo sul prezzo" },
    { indicatore: "scoreboard_procedure_in_lotti", label: "Procedure suddivise in lotti" },
    { indicatore: "scoreboard_offerte_da_pmi", label: "Offerte da PMI" },
    { indicatore: "scoreboard_tempi_decisione", label: "Giorni tra scadenza offerte e aggiudicazione" },
  ];
  return (
    <table className="table">
      <caption>Single Market Scoreboard 2024: Italia e paese UE di riferimento (appalti sopra soglia)</caption>
      <thead>
        <tr>
          <th scope="col">Indicatore</th>
          <th scope="col" className="num">Italia</th>
          <th scope="col" className="num">Paese UE di riferimento</th>
        </tr>
      </thead>
      <tbody>
        {labels.map(({ indicatore, label }) => {
          const it = rows.find((r) => r.indicatore === indicatore && r.categoria === "Italia");
          const ref = rows.find((r) => r.indicatore === indicatore && r.categoria === "UE (paese di riferimento)");
          return (
            <tr key={indicatore}>
              <th scope="row">{label}</th>
              <td className="num">{cell(it)}</td>
              <td className="num">{cell(ref)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function TedSection({ data }: { data: AppaltiConcorrenzaData }) {
  const periodo = "2024-2026";
  const rows = data.indicatori.filter((r) => r.fonteId === "ted_aggiudicazioni");
  const totale = findIndicatore(rows, {
    indicatore: "lotti_con_una_sola_offerta",
    periodo,
    dimensione: "totale",
    categoria: "Tutte",
  });
  const nature = ["Lavori", "Servizi", "Forniture"];
  const criteri = ["Solo prezzo", "Qualità e prezzo", "Solo prezzo o costo"];
  const pesi = filterIndicatori(rows, {
    indicatore: "distribuzione_peso_prezzo",
    periodo,
    dimensione: "totale",
    categoria: "Tutte",
  }).sort((a, b) => a.sottocategoria.localeCompare(b.sottocategoria, "it"));

  return (
  <section className="panel" aria-labelledby="ted-title">
    <h2 id="ted-title" className="panel-title">TED: lotti sopra soglia UE (2024-2026)</h2>
    <p>
      Avvisi di aggiudicazione con almeno un committente in Italia, escluse le procedure negoziate senza bando.
      Il numero di offerte non è dichiarato in tutti gli avvisi.
    </p>
    <div className={`stat-strip ${styles.stats}`} aria-label="Sintesi TED">
      <div>
        <span className="stat-label">Lotti con una sola offerta</span>
        <strong className="stat-value">{cell(totale)}</strong>
        <span className="stat-note">
          {totale?.nBase ? `su ${integer(totale.nBase)} lotti con offerte dichiarate` : "base non disponibile"}
        </span>
      </div>
    </div>
    <h3 className="panel-title">Per tipo di contratto</h3>
    <table className="table">
      <thead>
        <tr>
          <th scope="col">Natura</th>
          <th scope="col" className="num">Quota a un&apos;offerta</th>
        </tr>
      </thead>
      <tbody>
        {nature.map((natura) => {
          const row = findIndicatore(rows, {
            indicatore: "lotti_con_una_sola_offerta",
            periodo,
            dimensione: "natura",
            categoria: natura,
          });
          return (
            <tr key={natura}>
              <th scope="row">{natura}</th>
              <td className="num">{cell(row)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
    <h3 className="panel-title">Per criterio di aggiudicazione</h3>
    <table className="table">
      <thead>
        <tr>
          <th scope="col">Criterio</th>
          <th scope="col" className="num">Quota a un&apos;offerta</th>
        </tr>
      </thead>
      <tbody>
        {criteri.map((criterio) => {
          const row = findIndicatore(rows, {
            indicatore: "lotti_con_una_sola_offerta",
            periodo,
            dimensione: "criterio",
            categoria: criterio,
          });
          return (
            <tr key={criterio}>
              <th scope="row">{criterio}</th>
              <td className="num">{cell(row)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
    <h3 className="panel-title">Distribuzione del peso del prezzo (avvisi a lotto unico)</h3>
    <table className="table">
      <caption>Dove i pesi numerici dei criteri sono dichiarati negli avvisi TED</caption>
      <thead>
        <tr>
          <th scope="col">Fascia di peso del prezzo</th>
          <th scope="col" className="num">Quota di avvisi</th>
        </tr>
      </thead>
      <tbody>
        {pesi.length === 0 ? (
          <tr>
            <td colSpan={2}>Dati non disponibili in questa lettura.</td>
          </tr>
        ) : (
          pesi.map((row) => (
            <tr key={row.sottocategoria}>
              <th scope="row">{row.sottocategoria}</th>
              <td className="num">{formatIndicatoreValore(row)}</td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  </section>
  );
}

export default async function ConcorrenzaPage() {
  const data = await tryLoadAppaltiConcorrenza();
  const indicatorCount = data?.indicatori.length ?? 0;

  return (
    <main className={`shell page ${styles.page}`}>
      <nav aria-label="Percorso">
        <Link href="/appalti">Appalti pubblici</Link> / Concorrenza nelle gare
      </nav>
      <div className="page-intro">
        <p className="eyebrow">Partecipazione alle gare · prima versione</p>
        <h1>Quanta concorrenza c&apos;è nelle gare pubbliche?</h1>
        <p>
          Indicatori aggregati da fonti ufficiali: rapporto quadrimestrale ANAC gennaio-aprile 2026, Scoreboard UE
          2024 e avvisi TED sopra soglia. I numeri arrivano dal database del sito, non dal codice della pagina.
        </p>
      </div>

      {!data ? (
        <aside className="notice" role="alert">
          <h2 className="panel-title">Dati temporaneamente non disponibili</h2>
          <p>
            In questo ambiente non è stato possibile leggere gli indicatori caricati nel backend. La pagina resta
            online; riprova più tardi o consulta le fonti elencate nell&apos;issue pubblica sul repository.
          </p>
        </aside>
      ) : (
        <>
          <aside className="notice" aria-labelledby="lettura-limiti">
            <h2 id="lettura-limiti">Come leggere questi numeri</h2>
            <p>
              Un solo partecipante o una sola offerta non dimostrano da soli una gara chiusa, come ricorda ANAC:
              molti concorrenti non provano da soli una concorrenza reale. I dati ANAC del primo quadrimestre 2026
              sono provvisori; TED copre solo gli appalti sopra soglia UE.
            </p>
            <p>
              In questa lettura ci sono <strong>{integer(indicatorCount)}</strong> indicatori aggregati e{" "}
              <strong>{integer(data.domande.length)}</strong> domande di ricerca.
            </p>
          </aside>

          <section aria-labelledby="anac-title">
            <h2 id="anac-title" className="panel-title">ANAC, gennaio-aprile 2026</h2>
            <AnacHeadline data={data} />
            <NaturaTable data={data} />
          </section>

          <section className="panel" aria-labelledby="scoreboard-title">
            <h2 id="scoreboard-title" className="panel-title">Scoreboard Unione europea 2024</h2>
            <ScoreboardTable data={data} />
          </section>

          <TedSection data={data} />

          <section className="panel" aria-labelledby="fonti-title">
            <h2 id="fonti-title" className="panel-title">Fonti e licenze</h2>
            <ul>
              {data.fonti.map((fonte) => (
                <li key={fonte.id}>
                  <p>
                    <a href={fonte.url} rel="noreferrer" target="_blank">
                      {fonte.nome}
                    </a>
                    {" · "}
                    {fonte.ente}
                    {!fonte.caricata ? " · dati non ancora integrati nel backend" : null}
                  </p>
                  <p>
                    <strong>Periodo:</strong> {fonte.periodo}. <strong>Licenza:</strong>{" "}
                    {fonte.licenzaUrl ? (
                      <a href={fonte.licenzaUrl} rel="noreferrer" target="_blank">
                        {fonte.licenza}
                      </a>
                    ) : (
                      fonte.licenza
                    )}
                  </p>
                  <p>{fonte.copertura}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className="panel" aria-labelledby="lacune-title">
            <h2 id="lacune-title" className="panel-title">Lacune ancora da colmare</h2>
            <ul className={styles.gapList}>
              {data.fonti
                .filter((f) => !f.caricata || f.lacune)
                .map((f) => (
                  <li key={f.id}>
                    <strong>{f.nome}:</strong> {f.lacune}
                  </li>
                ))}
            </ul>
          </section>

          <section aria-labelledby="domande-title">
            <h2 id="domande-title" className="panel-title">Domande da approfondire</h2>
            <ol className={styles.domande}>
              {data.domande.map((d) => (
                <li key={d.id} className={styles.domanda}>
                  <h3>{d.tema}</h3>
                  <p>{d.domanda}</p>
                  <p>
                    <strong>Con i dati di oggi:</strong> {d.datiDisponibili}
                  </p>
                  <p>
                    <strong>Cosa manca:</strong> {d.lacune}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}

      <section className="panel" aria-labelledby="altre-pagine">
        <h2 id="altre-pagine" className="panel-title">Altre letture sugli appalti</h2>
        <p>
          <Link href="/appalti">Quadro nazionale CIG 2025</Link> ·{" "}
          <Link href="/appalti/ted">Avvisi TED di agosto 2026</Link> ·{" "}
          <Link href="/appalti/bandi-aperti">Bandi aperti</Link>
        </p>
        {data?.fonti[0]?.consultataIl ? (
          <p className="stat-note">Ultimo aggiornamento fonti in backend: {longDate(data.fonti[0].consultataIl)}</p>
        ) : null}
      </section>
    </main>
  );
}