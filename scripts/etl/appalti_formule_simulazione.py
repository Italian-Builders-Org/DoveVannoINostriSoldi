#!/usr/bin/env python3
"""Simula quanti punti economici prende un ribasso del 10, 20 o 30% con le formule più usate nei
disciplinari per trasformare il ribasso in punteggio.

Scenario base: tre offerte con ribasso 10, 20 e 30% sulla base di gara. Il ribasso massimo è 30%,
la media 20%. I punti sono calcolati su un punteggio economico massimo di 20 e di 30 punti, i due
pesi del prezzo più frequenti negli avvisi TED a lotto unico 2024-2026.

Il risultato è una simulazione, non un dato osservato: le righe hanno una fonte propria e vanno
caricate accanto agli indicatori della concorrenza con lo stesso modello (fonte, indicatore,
periodo, dimensione, categoria, sottocategoria, valore, unità, base, nota).

Uso:
  python3 appalti_formule_simulazione.py --out formule_simulazione.json
"""
import argparse
import json

FONTE_ID = "dvns_simulazione_formule"
SCENARIO = (10.0, 20.0, 30.0)
RIBASSI = (10.0, 20.0, 30.0)


def _controlla(ribasso, offerte):
    if not offerte:
        raise ValueError("servono le offerte dello scenario")
    if ribasso < 0 or min(offerte) < 0:
        raise ValueError("ribasso negativo")
    if ribasso > max(offerte):
        raise ValueError("il ribasso deve essere una delle offerte dello scenario")
    return max(offerte)


def lineare(ribasso, offerte):
    """Punti proporzionali al ribasso: R / Rmax."""
    rmax = _controlla(ribasso, offerte)
    return 1.0 if rmax == 0 else ribasso / rmax


def prezzo_minimo(ribasso, offerte):
    """Prezzo più basso diviso prezzo offerto (base di gara = 100)."""
    rmax = _controlla(ribasso, offerte)
    return (100 - rmax) / (100 - ribasso)


def bilineare(ribasso, offerte, x=0.9):
    """Formula bilineare con soglia sulla media dei ribassi (linee guida ANAC n. 2).
    Fino alla media il coefficiente sale a X; oltre la media sale lentamente da X a 1."""
    rmax = _controlla(ribasso, offerte)
    rmedia = sum(offerte) / len(offerte)
    if ribasso >= rmax:
        return 1.0
    if ribasso <= rmedia:
        return 0.0 if rmedia == 0 else x * ribasso / rmedia
    return x + (1 - x) * (ribasso - rmedia) / (rmax - rmedia)


def concava(ribasso, offerte, alfa=0.5):
    """(R / Rmax) elevato ad alfa < 1: premia di più i primi punti di ribasso."""
    return lineare(ribasso, offerte) ** alfa


def con_tetto(ribasso, offerte, tetto=20.0):
    """Punteggio pieno oltre un ribasso soglia, lineare sotto."""
    _controlla(ribasso, offerte)
    return min(ribasso / tetto, 1.0)


FORMULE = {
    "Lineare": lineare,
    "Prezzo minimo": prezzo_minimo,
    "Bilineare (X = 0,90)": lambda r, o: bilineare(r, o, x=0.9),
    "Bilineare (X = 0,85)": lambda r, o: bilineare(r, o, x=0.85),
    "Concava (radice)": lambda r, o: concava(r, o, alfa=0.5),
    "Con tetto al 20%": lambda r, o: con_tetto(r, o, tetto=20.0),
}

NOTA = (
    "Simulazione: tre offerte con ribasso 10, 20 e 30% sulla base di gara. "
    "Non è un dato osservato nelle gare."
)


def righe_indicatori(pesi=(20, 30)):
    righe = []
    for peso in pesi:
        for nome, formula in FORMULE.items():
            punti = {r: formula(r, list(SCENARIO)) * peso for r in RIBASSI}
            for r in RIBASSI:
                righe.append({
                    "fonte_id": FONTE_ID,
                    "indicatore": "punti_prezzo_simulati",
                    "periodo": f"peso {peso}",
                    "dimensione": "formula",
                    "categoria": nome,
                    "sottocategoria": f"ribasso {int(r)}%",
                    "valore": round(punti[r], 4),
                    "unita": f"punti su {peso}",
                    "n_base": None,
                    "nota": NOTA,
                })
            righe.append({
                "fonte_id": FONTE_ID,
                "indicatore": "divario_punti_30_10",
                "periodo": f"peso {peso}",
                "dimensione": "formula",
                "categoria": nome,
                "sottocategoria": "",
                "valore": round(punti[30.0] - punti[10.0], 4),
                "unita": f"punti su {peso}",
                "n_base": None,
                "nota": NOTA + " Differenza di punti tra il ribasso del 30% e quello del 10%.",
            })
    return righe


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    righe = righe_indicatori()
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump({"fonte_id": FONTE_ID, "righe": righe}, f, ensure_ascii=False, indent=1)
    print(f"{len(righe)} righe scritte in {a.out}")


if __name__ == "__main__":
    main()
