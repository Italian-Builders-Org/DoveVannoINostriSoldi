"use client";

import { useMemo, useState } from "react";

import type {
  SimulatoriFonte,
  SimulatoriParametro,
  SimulatoriSuperbolloSnapshot,
} from "@/lib/simulatori/contract";
import { parametroMap } from "@/lib/simulatori/contract";
import {
  bandaIncertezza,
  simulaSuperbollo,
  superbolloAuto,
} from "@/lib/simulatori/superbollo-engine";
import {
  buildInputFromParams,
  SCENARIO_PRESETS,
  type ScenarioPresetId,
} from "@/lib/simulatori/superbollo-scenarios";

const euro = new Intl.NumberFormat("it-IT", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

const mln = new Intl.NumberFormat("it-IT", {
  maximumFractionDigits: 1,
});

function formatMln(value: number): string {
  return `${mln.format(value)} mln €`;
}

function naturaLabel(natura: string): string {
  switch (natura) {
    case "dato":
      return "dato";
    case "derivato":
      return "derivato";
    case "stima_fonte":
      return "stima da fonte";
    case "ipotesi":
      return "ipotesi";
    default:
      return natura;
  }
}

type Props = {
  snapshot: SimulatoriSuperbolloSnapshot;
};

type SliderKey = "elasticita" | "auto_estero_recuperate" | "kw_auto_tipo" | "prezzo_tassate_proxy";

const SLIDERS: { key: SliderKey; label: string }[] = [
  { key: "elasticita", label: "Elasticità (illustrativa)" },
  { key: "auto_estero_recuperate", label: "Auto recuperate dall'estero all'anno" },
  { key: "kw_auto_tipo", label: "Potenza auto tipo (kW)" },
  { key: "prezzo_tassate_proxy", label: "Prezzo auto tipo (IVA inclusa, euro)" },
];

export function SuperbolloClient({ snapshot }: Props) {
  const parametriSuperbollo = useMemo(
    () => snapshot.parametri.filter((p) => p.misuraId === "superbollo"),
    [snapshot.parametri],
  );
  const map = useMemo(() => parametroMap(parametriSuperbollo), [parametriSuperbollo]);
  const fontiById = useMemo(
    () => new Map(snapshot.fonti.map((f) => [f.id, f] as const)),
    [snapshot.fonti],
  );

  const [scenarioId, setScenarioId] = useState<ScenarioPresetId>("sconto_185_200");
  const [overrides, setOverrides] = useState<Partial<Record<string, number>>>({});

  const preset = SCENARIO_PRESETS.find((s) => s.id === scenarioId) ?? SCENARIO_PRESETS[0];

  const mergedParams: SimulatoriParametro[] = useMemo(
    () =>
      parametriSuperbollo.map((p) =>
        overrides[p.chiave] !== undefined ? { ...p, valoreDefault: overrides[p.chiave]! } : p,
      ),
    [parametriSuperbollo, overrides],
  );

  const input = useMemo(
    () => buildInputFromParams(mergedParams, { ...preset, override: overrides }),
    [mergedParams, preset, overrides],
  );

  const output = useMemo(() => simulaSuperbollo(input), [input]);
  const banda = useMemo(() => {
    const el = map.get("elasticita");
    const pr = map.get("prezzo_tassate_proxy");
    const elasticitaBounds =
      el && el.valoreMin !== null && el.valoreMax !== null
        ? ([el.valoreMin, el.valoreMax] as [number, number])
        : undefined;
    const prezzoBounds =
      pr && pr.valoreMin !== null && pr.valoreMax !== null
        ? ([pr.valoreMin, pr.valoreMax] as [number, number])
        : undefined;
    return bandaIncertezza(input, {
      elasticita: elasticitaBounds,
      prezzoIvato: prezzoBounds,
    });
  }, [input, map]);

  const serieVersato = snapshot.serie
    .filter((s) => s.metrica === "superbollo_versato_cassa" && s.anno === 2025)
    .map((s) => s.valore);

  const esempioSuperbollo = superbolloAuto({
    kw: overrides.kw_auto_tipo ?? input.kw,
    annoCostruzione: 2025,
    annoPagamento: 2027,
  });

  function setSlider(key: SliderKey, raw: string) {
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    setOverrides((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <div style={{ display: "grid", gap: "1.5rem", maxWidth: "48rem" }}>
      <p
        role="note"
        style={{
          margin: 0,
          padding: "0.75rem 1rem",
          border: "1px solid #c9a227",
          background: "#fff8e6",
        }}
      >
        Stime e scenari, non previsioni. I risultati dipendono da ipotesi dichiarate e da dati che
        possono non coincidere tra fonti diverse.
      </p>

      <section aria-labelledby="scenari-heading">
        <h2 id="scenari-heading">Scenario</h2>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
          {SCENARIO_PRESETS.map((s) => (
            <label key={s.id} style={{ display: "flex", gap: "0.5rem", alignItems: "flex-start" }}>
              <input
                type="radio"
                name="scenario"
                value={s.id}
                checked={scenarioId === s.id}
                onChange={() => {
                  setScenarioId(s.id);
                  setOverrides({});
                }}
              />
              <span>
                <strong>{s.titolo}</strong>
                <br />
                <span style={{ fontSize: "0.9rem", color: "#444" }}>{s.descrizione}</span>
              </span>
            </label>
          ))}
        </div>
      </section>

      <section aria-labelledby="param-heading">
        <h2 id="param-heading">Parametri dello scenario</h2>
        <ul style={{ margin: 0, paddingLeft: "1.25rem", fontSize: "0.95rem" }}>
          {SLIDERS.map(({ key, label }) => {
            const meta = map.get(key);
            if (!meta || meta.valoreDefault === null) return null;
            const min = meta.valoreMin ?? meta.valoreDefault;
            const max = meta.valoreMax ?? meta.valoreDefault;
            const step = meta.passo ?? 1;
            const value = overrides[key] ?? meta.valoreDefault;
            return (
              <li key={key} style={{ marginBottom: "0.75rem", listStyle: "none" }}>
                <label style={{ display: "block" }}>
                  {label}
                  <span style={{ color: "#666" }}> ({naturaLabel(meta.natura)})</span>
                  <input
                    type="range"
                    min={min}
                    max={max}
                    step={step}
                    value={value}
                    onChange={(e) => setSlider(key, e.target.value)}
                    style={{ display: "block", width: "100%", marginTop: "0.25rem" }}
                  />
                  <span>{key === "prezzo_tassate_proxy" ? euro.format(value) : value}</span>
                </label>
              </li>
            );
          })}
        </ul>
        <p style={{ fontSize: "0.9rem", color: "#444" }}>
          Superbollo annuo su un&apos;auto tipo ({input.kw} kW, immatricolata nel 2025, pagamento nel
          2027): <strong>{euro.format(esempioSuperbollo)}</strong> con legge vigente.
        </p>
      </section>

      <section aria-labelledby="risultati-heading">
        <h2 id="risultati-heading">Risultati (indicativi)</h2>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.95rem" }}>
          <tbody>
            <tr>
              <th scope="row" style={{ textAlign: "left", padding: "0.35rem 0" }}>
                Costo statico (orizzonte)
              </th>
              <td>{formatMln(output.costoStaticoMln)}</td>
            </tr>
            <tr>
              <th scope="row" style={{ textAlign: "left", padding: "0.35rem 0" }}>
                Auto aggiuntive stimate l&apos;anno
              </th>
              <td>{Math.round(output.autoAggiuntiveAnno).toLocaleString("it-IT")}</td>
            </tr>
            <tr>
              <th scope="row" style={{ textAlign: "left", padding: "0.35rem 0" }}>
                Gettito indotto (orizzonte)
              </th>
              <td>{formatMln(output.gettitoIndottoMln)}</td>
            </tr>
            <tr>
              <th scope="row" style={{ textAlign: "left", padding: "0.35rem 0" }}>
                Saldo netto (orizzonte)
              </th>
              <td>{formatMln(output.saldoNettoMln)}</td>
            </tr>
            <tr>
              <th scope="row" style={{ textAlign: "left", padding: "0.35rem 0" }}>
                Pareggio (auto in più l&apos;anno, ordine di grandezza)
              </th>
              <td>
                {output.pareggioAutoAnno === null
                  ? "n.d."
                  : Math.round(output.pareggioAutoAnno).toLocaleString("it-IT")}
              </td>
            </tr>
            <tr>
              <th scope="row" style={{ textAlign: "left", padding: "0.35rem 0" }}>
                Saldo netto, fascia parametri
              </th>
              <td>
                tra {formatMln(banda.basso.saldoNettoMln)} e {formatMln(banda.alto.saldoNettoMln)}
              </td>
            </tr>
          </tbody>
        </table>
        {output.note.length > 0 && (
          <ul style={{ fontSize: "0.9rem", color: "#444" }}>
            {output.note.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
        <p style={{ fontSize: "0.85rem", color: "#555" }}>
          Valore stimato per auto aggiuntiva (primo anno): IVA, IPT e bollo regionali circa{" "}
          {euro.format(output.valorePerAutoPrimoAnno)}. IVA e IPT sono una tantum; il superbollo perso
          si ripete ogni anno.
        </p>
      </section>

      {snapshot.discrepanze.length > 0 && (
        <section aria-labelledby="disc-heading">
          <h2 id="disc-heading">Gettito 2025: fonti diverse</h2>
          {snapshot.discrepanze.map((d) => (
            <article key={d.id} style={{ marginBottom: "1rem" }}>
              <h3 style={{ fontSize: "1rem", marginBottom: "0.35rem" }}>{d.titolo}</h3>
              <p style={{ margin: "0 0 0.5rem" }}>{d.testo}</p>
              <ul style={{ margin: 0 }}>
                {d.valori.map((v) => (
                  <li key={v.etichetta}>
                    {v.etichetta}: {formatMln(v.mln)}
                    {fontiById.get(v.fonteId) ? (
                      <>
                        {" "}
                        (
                        <a href={fontiById.get(v.fonteId)!.url} rel="noopener noreferrer">
                          fonte
                        </a>
                        )
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
              {serieVersato[0] !== undefined && (
                <p style={{ fontSize: "0.9rem", color: "#444", marginTop: "0.5rem" }}>
                  Nel dataset compare anche {formatMln(serieVersato[0])} di cassa 2025 sui capitoli
                  1220+1221 art. 01 (Rendiconto RGS): serie primaria per il confronto storico.
                </p>
              )}
            </article>
          ))}
        </section>
      )}

      <section aria-labelledby="fonti-heading">
        <h2 id="fonti-heading">Fonti usate nel dataset</h2>
        <p style={{ fontSize: "0.9rem" }}>
          Versione dati: {snapshot.version} (osservata il{" "}
          {new Intl.DateTimeFormat("it-IT").format(new Date(`${snapshot.observedAt}T12:00:00Z`))}).
          {snapshot.nota}
        </p>
        <details>
          <summary>Elenco fonti ({snapshot.fonti.length})</summary>
          <ul style={{ fontSize: "0.85rem", maxHeight: "16rem", overflow: "auto" }}>
            {snapshot.fonti.map((f: SimulatoriFonte) => (
              <li key={f.id} style={{ marginBottom: "0.35rem" }}>
                <a href={f.url} rel="noopener noreferrer">
                  {f.titolo}
                </a>
                {f.editore ? ` · ${f.editore}` : ""}
                {f.affidabilita ? ` · ${f.affidabilita}` : ""}
              </li>
            ))}
          </ul>
        </details>
      </section>
    </div>
  );
}