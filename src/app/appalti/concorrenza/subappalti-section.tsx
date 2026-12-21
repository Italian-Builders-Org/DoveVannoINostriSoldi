"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { formatIndicatoreValore, type AppaltiConcorrenzaIndicatore } from "@/lib/appalti-concorrenza";
import {
  SUBAPPALTI_FASCIA_SLICES,
  SUBAPPALTI_NATURA_SLICES,
  type SubappaltiConcorrenzaPresentation,
  type SubappaltiSliceId,
} from "@/lib/appalti-concorrenza-subappalti";
import { integer } from "@/lib/format";
import base from "../appalti.module.css";
import { ScrollRegion } from "../scroll-region";
import styles from "./concorrenza.module.css";

type TabId = "imprese" | "coppie" | "classificazioni" | "stazioni";

type ClassificazioneKind = "soa" | "cpv";

function pseudoRow(unita: string, valore: number | null): AppaltiConcorrenzaIndicatore {
  return {
    fonteId: "anac_od_subappalti",
    indicatore: "display",
    periodo: "2025",
    dimensione: "display",
    categoria: "",
    sottocategoria: "",
    valore,
    unita,
    nBase: null,
    nota: null,
  };
}

function display(unita: string, valore: number | null): string {
  if (valore === null) return "n.d.";
  return formatIndicatoreValore(pseudoRow(unita, valore));
}

function displayEuro(valore: number | null): string {
  return display("euro", valore);
}

function displayPercent(valore: number | null, unita = "%"): string {
  return display(unita.startsWith("%") ? unita : "%", valore);
}

function CompareBar({
  label,
  con,
  senza,
  unita,
  maxScale,
}: {
  label: string;
  con: number | null;
  senza: number | null;
  unita: string;
  maxScale?: number;
}) {
  const scale =
    maxScale ??
    Math.max(
      con ?? 0,
      senza ?? 0,
      unita === "%" || unita.includes("%") ? 100 : 1,
    );
  const width = (value: number | null) => (value === null || scale <= 0 ? 0 : Math.min(100, (value / scale) * 100));
  return (
    <li>
      <span className={styles.compareLabel}>{label}</span>
      <div className={styles.compareRow}>
        <span className={styles.compareTag}>Con subappalti</span>
        <div className={styles.compareTrack} aria-hidden="true">
          <i className={styles.compareCon} style={{ width: `${width(con)}%` }} />
        </div>
        <strong>{display(unita, con)}</strong>
      </div>
      <div className={styles.compareRow}>
        <span className={styles.compareTag}>Senza subappalti</span>
        <div className={styles.compareTrack} aria-hidden="true">
          <i className={styles.compareSenza} style={{ width: `${width(senza)}%` }} />
        </div>
        <span>{display(unita, senza)}</span>
      </div>
    </li>
  );
}

function ConfrontoGare({ data, sliceId }: { data: SubappaltiConcorrenzaPresentation; sliceId: SubappaltiSliceId }) {
  const metriche = data.confrontoPerFetta[sliceId];
  if (!metriche) {
    return <p className={base.note}>Per questa combinazione non ci sono dati nel dataset corrente.</p>;
  }
  return (
    <>
      <p className={base.note}>
        Gare aggiudicate nel perimetro:{" "}
        <strong>{metriche.gareAggiudicateCon !== null ? integer(metriche.gareAggiudicateCon) : "n.d."}</strong> con
        subappalti autorizzati,{" "}
        <strong>{metriche.gareAggiudicateSenza !== null ? integer(metriche.gareAggiudicateSenza) : "n.d."}</strong> senza.
      </p>
      <ul className={styles.compareList} aria-label="Confronto gare con e senza subappalti">
        <CompareBar
          label="Quota gare a un solo partecipante"
          con={metriche.quotaUnPartecipanteCon}
          senza={metriche.quotaUnPartecipanteSenza}
          unita="% CIG"
        />
        <CompareBar
          label="Partecipanti mediani per procedura"
          con={metriche.partecipantiMedianaCon}
          senza={metriche.partecipantiMedianaSenza}
          unita="operatori"
        />
        <CompareBar
          label="Partecipanti medi per procedura"
          con={metriche.partecipantiMediaCon}
          senza={metriche.partecipantiMediaSenza}
          unita="operatori per procedura"
        />
        <CompareBar
          label="Ribasso mediano"
          con={metriche.ribassoMedianoCon}
          senza={metriche.ribassoMedianoSenza}
          unita="%"
        />
        <CompareBar
          label="Valore mediano del lotto"
          con={metriche.valoreMedianoLottoCon}
          senza={metriche.valoreMedianoLottoSenza}
          unita="euro"
        />
      </ul>
    </>
  );
}

function OperatorLink({
  label,
  href,
}: {
  label: string;
  href: string | undefined;
}) {
  if (href) {
    return (
      <Link href={href} prefetch={false}>
        {label}
      </Link>
    );
  }
  return <>{label}</>;
}

function IncrocioKpi({ data }: { data: SubappaltiConcorrenzaPresentation }) {
  if (data.incrocio.length === 0) return null;
  return (
    <div className={styles.incrocioGrid} aria-label="Collegamenti tra subappaltatori e partecipanti">
      {data.incrocio.map((voce) => (
        <article key={voce.id} className={styles.incrocioCard}>
          <h3>{voce.titolo}</h3>
          <p>{voce.descrizione}</p>
          <dl>
            <div>
              <dt>Autorizzazioni</dt>
              <dd>{voce.autorizzazioni !== null ? integer(voce.autorizzazioni) : "n.d."}</dd>
            </div>
            <div>
              <dt>CIG distinti</dt>
              <dd>{voce.cigDistinti !== null ? integer(voce.cigDistinti) : "n.d."}</dd>
            </div>
            <div>
              <dt>Quota sulle autorizzazioni</dt>
              <dd>{displayPercent(voce.quotaAutorizzazioni, "% autorizzazioni")}</dd>
            </div>
            <div>
              <dt>Quota sui CIG</dt>
              <dd>{displayPercent(voce.quotaCig, "% CIG")}</dd>
            </div>
          </dl>
        </article>
      ))}
    </div>
  );
}

function RankTabs({ tabs, active, onChange }: { tabs: { id: TabId; label: string }[]; active: TabId; onChange: (id: TabId) => void }) {
  return (
    <div className={`segmented ${styles.rankTabs}`} role="tablist" aria-label="Classifiche subappalti">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={active === tab.id}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

function ImpreseTable({ data }: { data: SubappaltiConcorrenzaPresentation }) {
  if (data.imprese.length === 0) return <EmptyRank message="Nessuna impresa subappaltatrice nel dataset." />;
  return (
    <ScrollRegion className="table-scroll" role="region" aria-label="Imprese subappaltatrici" tabIndex={0}>
      <p className={base.tableHint}>Scorri la tabella verso destra →</p>
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Impresa subappaltatrice</th>
            <th scope="col" className="num">CIG distinti</th>
            <th scope="col" className="num">Autorizzazioni</th>
            <th scope="col" className="num">Valore gare principali</th>
            <th scope="col">Cat. prevalente</th>
            <th scope="col" className="num">Quota gare a 1 partecipante</th>
            <th scope="col" className="num">Ribasso mediano gara</th>
          </tr>
        </thead>
        <tbody>
          {data.imprese.map((riga) => (
            <tr key={riga.codiceFiscale}>
              <th scope="row">
                <OperatorLink label={riga.nome} href={data.operatorHrefByKey[riga.codiceFiscale]} />
              </th>
              <td className="num">{riga.cigDistinti !== null ? integer(riga.cigDistinti) : "n.d."}</td>
              <td className="num">{riga.autorizzazioni !== null ? integer(riga.autorizzazioni) : "n.d."}</td>
              <td className="num">{displayEuro(riga.valoreGarePrincipali)}</td>
              <td>{riga.categoriaPrevalente ?? "n.d."}</td>
              <td className="num">{displayPercent(riga.quotaGareUnPartecipante, "% CIG")}</td>
              <td className="num">{displayPercent(riga.ribassoMedianoGara)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

function CoppieTable({ data }: { data: SubappaltiConcorrenzaPresentation }) {
  if (data.coppie.length === 0) return <EmptyRank message="Nessuna coppia vincitore e subappaltatore nel dataset." />;
  return (
    <ScrollRegion className="table-scroll" role="region" aria-label="Coppie vincitore e subappaltatore" tabIndex={0}>
      <p className={base.tableHint}>Scorri la tabella verso destra →</p>
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Vincitore</th>
            <th scope="col">Subappaltatore</th>
            <th scope="col" className="num">CIG distinti</th>
            <th scope="col" className="num">Autorizzazioni</th>
            <th scope="col" className="num">Valore gare principali</th>
            <th scope="col">Stazione appaltante principale</th>
          </tr>
        </thead>
        <tbody>
          {data.coppie.map((riga) => (
            <tr key={`${riga.vincitore}-${riga.subappaltatore}`}>
              <th scope="row">
                <OperatorLink
                  label={riga.vincitore}
                  href={riga.cfVincitore ? data.operatorHrefByKey[`v-${riga.cfVincitore}`] : undefined}
                />
              </th>
              <td>
                <OperatorLink
                  label={riga.subappaltatore}
                  href={riga.cfSubappaltatore ? data.operatorHrefByKey[`s-${riga.cfSubappaltatore}`] : undefined}
                />
              </td>
              <td className="num">{riga.cigDistinti !== null ? integer(riga.cigDistinti) : "n.d."}</td>
              <td className="num">{riga.autorizzazioni !== null ? integer(riga.autorizzazioni) : "n.d."}</td>
              <td className="num">{displayEuro(riga.valoreGarePrincipali)}</td>
              <td>{riga.stazioneAppaltantePrincipale ?? "n.d."}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

function ClassificazioniPanel({
  data,
  kind,
  onKind,
}: {
  data: SubappaltiConcorrenzaPresentation;
  kind: ClassificazioneKind;
  onKind: (k: ClassificazioneKind) => void;
}) {
  return (
  <div className={styles.classificazioniBlock}>
    <div className={`segmented ${styles.classToggle}`} role="tablist" aria-label="Categorie merceologiche">
      <button type="button" role="tab" aria-selected={kind === "soa"} onClick={() => onKind("soa")}>
        SOA
      </button>
      <button type="button" role="tab" aria-selected={kind === "cpv"} onClick={() => onKind("cpv")}>
        CPV
      </button>
    </div>
    {kind === "soa" ? <SoaTable data={data} /> : <CpvTable data={data} />}
  </div>
  );
}

function SoaTable({ data }: { data: SubappaltiConcorrenzaPresentation }) {
  if (data.categorieSoa.length === 0) return <EmptyRank message="Nessuna categoria SOA nel dataset." />;
  return (
    <ScrollRegion className="table-scroll" role="region" aria-label="Categorie SOA" tabIndex={0}>
      <p className={base.tableHint}>Scorri la tabella verso destra →</p>
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Categoria SOA</th>
            <th scope="col" className="num">Autorizzazioni</th>
            <th scope="col" className="num">CIG distinti</th>
            <th scope="col" className="num">Quota prevalente</th>
            <th scope="col">Prevalente / scorporabile</th>
          </tr>
        </thead>
        <tbody>
          {data.categorieSoa.map((riga) => (
            <tr key={riga.codiceSoa}>
              <th scope="row">
                {riga.codiceSoa}
                <span className={styles.tableSub}>{riga.etichetta}</span>
              </th>
              <td className="num">{riga.autorizzazioni !== null ? integer(riga.autorizzazioni) : "n.d."}</td>
              <td className="num">{riga.cigDistinti !== null ? integer(riga.cigDistinti) : "n.d."}</td>
              <td className="num">{displayPercent(riga.quotaPrevalente)}</td>
              <td>
                {riga.prevalente || riga.scorporabile ? (
                  <>
                    {riga.prevalente
                      ? `Prevalente: ${integer(riga.prevalente.count)} (${displayPercent(riga.prevalente.pct)})`
                      : null}
                    {riga.prevalente && riga.scorporabile ? " · " : null}
                    {riga.scorporabile
                      ? `Scorporabile: ${integer(riga.scorporabile.count)} (${displayPercent(riga.scorporabile.pct)})`
                      : null}
                  </>
                ) : (
                  "n.d."
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

function CpvTable({ data }: { data: SubappaltiConcorrenzaPresentation }) {
  if (data.cpv.length === 0) return <EmptyRank message="Nessun codice CPV nel dataset." />;
  return (
    <ScrollRegion className="table-scroll" role="region" aria-label="Codici CPV" tabIndex={0}>
      <table className="table">
        <thead>
          <tr>
            <th scope="col">CPV</th>
            <th scope="col" className="num">Autorizzazioni</th>
            <th scope="col" className="num">CIG distinti</th>
          </tr>
        </thead>
        <tbody>
          {data.cpv.map((riga) => (
            <tr key={riga.codiceCpv}>
              <th scope="row">
                {riga.codiceCpv}
                <span className={styles.tableSub}>{riga.descrizione}</span>
              </th>
              <td className="num">{riga.autorizzazioni !== null ? integer(riga.autorizzazioni) : "n.d."}</td>
              <td className="num">{riga.cigDistinti !== null ? integer(riga.cigDistinti) : "n.d."}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

function StazioniTable({ data }: { data: SubappaltiConcorrenzaPresentation }) {
  if (data.stazioniAppaltanti.length === 0) return <EmptyRank message="Nessuna stazione appaltante nel dataset." />;
  return (
    <ScrollRegion className="table-scroll" role="region" aria-label="Stazioni appaltanti" tabIndex={0}>
      <p className={base.tableHint}>Scorri la tabella verso destra →</p>
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Stazione appaltante</th>
            <th scope="col" className="num">CIG con subappalti</th>
            <th scope="col" className="num">Quota su gare aggiudicate 2025</th>
            <th scope="col" className="num">Autorizzazioni</th>
            <th scope="col" className="num">Valore gare principali (mln €)</th>
          </tr>
        </thead>
        <tbody>
          {data.stazioniAppaltanti.map((riga) => (
            <tr key={riga.codiceFiscale}>
              <th scope="row">{riga.denominazione}</th>
              <td className="num">{riga.cigDistinti !== null ? integer(riga.cigDistinti) : "n.d."}</td>
              <td className="num">{displayPercent(riga.quotaGareSa, "% CIG")}</td>
              <td className="num">{riga.autorizzazioni !== null ? integer(riga.autorizzazioni) : "n.d."}</td>
              <td className="num">
                {riga.valoreGarePrincipaliMeuro !== null ? `${integer(riga.valoreGarePrincipaliMeuro)} mln €` : "n.d."}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

function EmptyRank({ message }: { message: string }) {
  return <p className={base.note}>{message}</p>;
}

function SliceSelectors({
  sliceKind,
  sliceId,
  availableSlices,
  onKind,
  onSlice,
}: {
  sliceKind: "totale" | "natura" | "fascia";
  sliceId: SubappaltiSliceId;
  availableSlices: SubappaltiSliceId[];
  onKind: (kind: "totale" | "natura" | "fascia") => void;
  onSlice: (id: SubappaltiSliceId) => void;
}) {
  const naturaOptions = SUBAPPALTI_NATURA_SLICES.filter((n) => availableSlices.includes(n));
  const fasciaOptions = SUBAPPALTI_FASCIA_SLICES.filter((f) => availableSlices.includes(f));

  return (
    <div className={styles.sliceBlock}>
      <div className={`segmented ${styles.sliceKind}`} role="tablist" aria-label="Tipo di confronto">
        <button type="button" role="tab" aria-selected={sliceKind === "totale"} onClick={() => onKind("totale")}>
          Totale
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sliceKind === "natura"}
          onClick={() => onKind("natura")}
          disabled={naturaOptions.length === 0}
        >
          Per natura
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sliceKind === "fascia"}
          onClick={() => onKind("fascia")}
          disabled={fasciaOptions.length === 0}
        >
          Per fascia di importo
        </button>
      </div>
      {sliceKind === "natura" ? (
        <div className={`segmented ${styles.sliceSub}`} role="tablist" aria-label="Natura del contratto">
          {naturaOptions.map((n) => (
            <button key={n} type="button" role="tab" aria-selected={sliceId === n} onClick={() => onSlice(n)}>
              {n}
            </button>
          ))}
        </div>
      ) : null}
      {sliceKind === "fascia" ? (
        <div className={`segmented ${styles.sliceSub}`} role="tablist" aria-label="Fascia di importo">
          {fasciaOptions.map((f) => (
            <button key={f} type="button" role="tab" aria-selected={sliceId === f} onClick={() => onSlice(f)}>
              {f}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function SubappaltiSection({ data }: { data: SubappaltiConcorrenzaPresentation }) {
  const availableSlices = useMemo(
    () => Object.keys(data.confrontoPerFetta) as SubappaltiSliceId[],
    [data.confrontoPerFetta],
  );
  const [sliceKind, setSliceKind] = useState<"totale" | "natura" | "fascia">("totale");
  const [sliceId, setSliceId] = useState<SubappaltiSliceId>(() =>
    availableSlices.includes("totale") ? "totale" : availableSlices[0] ?? "totale",
  );
  const [rankTab, setRankTab] = useState<TabId>("imprese");
  const [classKind, setClassKind] = useState<ClassificazioneKind>("soa");

  const pickKind = (kind: "totale" | "natura" | "fascia") => {
    setSliceKind(kind);
    if (kind === "totale" && availableSlices.includes("totale")) setSliceId("totale");
    if (kind === "natura") {
      const first = SUBAPPALTI_NATURA_SLICES.find((n) => availableSlices.includes(n));
      if (first) setSliceId(first);
    }
    if (kind === "fascia") {
      const first = SUBAPPALTI_FASCIA_SLICES.find((f) => availableSlices.includes(f));
      if (first) setSliceId(first);
    }
  };

  const rankPanels: Record<TabId, ReactNode> = {
    imprese: <ImpreseTable data={data} />,
    coppie: <CoppieTable data={data} />,
    classificazioni: <ClassificazioniPanel data={data} kind={classKind} onKind={setClassKind} />,
    stazioni: <StazioniTable data={data} />,
  };

  if (!data.disponibile) return null;

  return (
    <section className={`panel ${base.subsetPanel}`} aria-labelledby="subappalti-anac-title">
      <div className={base.sectionHeading}>
        <div>
          <h2 id="subappalti-anac-title" className="panel-title">
            Chi vince i subappalti e come sono fatte le gare subappaltate (2025)
          </h2>
          <p>
            Procedure aggiudicate nel 2025 da 40.000 euro in su, stesso perimetro del resto della pagina. Le gare con
            almeno un subappalto autorizzato si confrontano con quelle senza autorizzazioni registrate su BDNCP.
          </p>
        </div>
        <span className="tag tag-neutral">ANAC BDNCP · gare 2025</span>
      </div>

      <h3 className={styles.subTitle}>Confronto tra gare con e senza subappalti</h3>
      <SliceSelectors
        sliceKind={sliceKind}
        sliceId={sliceId}
        availableSlices={availableSlices}
        onKind={pickKind}
        onSlice={setSliceId}
      />
      <ConfrontoGare data={data} sliceId={sliceId} />

      <h3 className={styles.subTitle}>Da dove arrivano i subappaltatori</h3>
      <IncrocioKpi data={data} />

      <h3 className={styles.subTitle}>Classifiche</h3>
      <RankTabs
        active={rankTab}
        onChange={setRankTab}
        tabs={[
          { id: "imprese", label: "Imprese subappaltatrici" },
          { id: "coppie", label: "Coppie vincitore e subappaltatore" },
          { id: "classificazioni", label: "SOA e CPV" },
          { id: "stazioni", label: "Stazioni appaltanti" },
        ]}
      />
      <div role="tabpanel">{rankPanels[rankTab]}</div>

      <details className={base.methodDetails}>
        <summary>Metodo e limiti dei dati sui subappalti</summary>
        <ul className={styles.metodoList}>
          <li>
            <strong>Fonte.</strong> ANAC Open Data BDNCP (licenza CC BY-SA 4.0), dataset Subappalti: procedure pubblicate
            nel 2025 da 40.000 euro in su e aggiudicate, esclusi affidamenti diretti, con estrazione aggiornata al 31
            ottobre 2026.
          </li>
          <li>
            <strong>Importi in euro.</strong> ANAC non pubblica l&apos;importo economico del singolo subappalto. I valori
            in euro nelle tabelle riguardano il valore complessivo dei lotti delle gare principali, non il compenso
            subappaltato.
          </li>
          <li>
            <strong>Autorizzazioni deduplicate.</strong> I delta mensili di BDNCP rigenerano gli identificativi hash delle
            righe: abbiamo deduplicato le autorizzazioni su una chiave naturale (CIG, impresa, categoria) per non
            contare due volte lo stesso subappalto.
          </li>
          <li>
            <strong>Pulizia dei codici fiscali.</strong> Quando negli open data compaiono inversioni tra codice fiscale
            dell&apos;appaltatore e del subappaltatore, i ruoli sono stati riallineati prima del calcolo degli indicatori.
          </li>
        </ul>
      </details>
    </section>
  );
}