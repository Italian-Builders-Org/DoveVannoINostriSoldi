#!/usr/bin/env python3
"""
Estrazione e aggregazione verificata degli Open Data MEF Dipartimento dell'Economia
sul censimento delle partecipazioni pubbliche (rilevazione al 31/12/2023).
"""
import csv
import json
import hashlib
from collections import Counter, defaultdict
from pathlib import Path

CSV_PATH = Path(__file__).resolve().parent.parent / "raw/dati_partecipazioni_anno_2023.csv"
OUT_PATH = Path(__file__).resolve().parent.parent / "mef_partecipazioni_summary.json"

def parse_num(val):
    if val is None:
        return None
    s = val.strip().replace(".", "").replace(",", ".")
    if not s or s.lower() in ("n.d.", "nd", "null", "-"):
        return None
    try:
        return float(s)
    except ValueError:
        return None

# Valori alla fonte incompatibili con le altre annualita MEF dello stesso organismo:
# restano nel CSV originale, ma sono esclusi da aggregati e classifiche.
VALORE_PRODUZIONE_ANOMALO = {
    "03152340265": "Curia Mercatorum: 6,22346E+11 nel 2023 contro 566.131 euro nel 2022",
}

def parse_pct(val):
    if val is None:
        return None
    s = val.strip().replace(",", ".")
    if not s:
        return None
    try:
        return float(s)
    except ValueError:
        return None

def clean_cf(val):
    if not val:
        return ""
    return val.strip().strip("[]").strip()

# Compute SHA256
sha = hashlib.sha256(CSV_PATH.read_bytes()).hexdigest()

rows = []
with CSV_PATH.open("r", encoding="latin-1", newline="") as f:
    reader = csv.DictReader(f, delimiter=";")
    fieldnames = reader.fieldnames
    for r in reader:
        rows.append(r)

# Distinct administrations and distinct partecipate (by CF or name if CF empty)
amm_set = {}
part_records = {}
part_holders = defaultdict(list)

by_amm_cat = Counter()
by_amm_reg = Counter()
part_by_reg = Counter()
part_by_stato = Counter()
part_by_forma = Counter()
part_by_controllo = defaultdict(set)
esito_ricognizione = Counter()
modalita_raz = Counter()

total_oneri_impegnati = 0.0
total_oneri_pagati_comp = 0.0
total_oneri_pagati_res = 0.0
rows_with_oneri = 0

for r in rows:
    amm_cf = clean_cf(r.get("Amministrazione Codice Fiscale", ""))
    amm_den = (r.get("Amministrazione Denominazione") or "").strip()
    amm_cat = (r.get("Amministrazione Categoria") or "").strip()
    amm_reg = (r.get("Amministrazione Regione Sede") or "").strip()
    if amm_cf:
        if amm_cf not in amm_set:
            amm_set[amm_cf] = {"denominazione": amm_den, "categoria": amm_cat, "regione": amm_reg}
    by_amm_cat[amm_cat] += 1
    by_amm_reg[amm_reg] += 1

    esito = (r.get("Esito della ricognizione") or "").strip()
    if esito:
        esito_ricognizione[esito] += 1
    mod_raz = (r.get("Modalità Razionalizzazione") or "").strip()
    if mod_raz:
        modalita_raz[mod_raz] += 1

    on_imp = parse_num(r.get("Totale oneri - Importo impegnato"))
    on_pc = parse_num(r.get("Totale oneri - Importo pagato c/competenza"))
    on_pr = parse_num(r.get("Totale oneri - Importo pagato c/residui"))
    if on_imp is not None:
        total_oneri_impegnati += on_imp
        rows_with_oneri += 1
    if on_pc is not None:
        total_oneri_pagati_comp += on_pc
    if on_pr is not None:
        total_oneri_pagati_res += on_pr

    p_cf = clean_cf(r.get("Partecipata Codice Fiscale", ""))
    p_den = (r.get("Partecipata Denominazione") or "").strip()
    p_key = p_cf if p_cf else f"NO_CF::{p_den}"
    quota = parse_pct(r.get("Quota partecipazione diretta (%)"))
    controllo = (r.get("Tipo controllo") or "").strip()

    part_holders[p_key].append({
        "amm_cf": amm_cf,
        "amm_den": amm_den,
        "amm_cat": amm_cat,
        "quota": quota,
        "indiretta": (r.get("Partecipazione indiretta") or "").strip(),
        "controllo": controllo,
        "oneri_impegnati": on_imp,
    })

    if p_key not in part_records:
        part_records[p_key] = {
            "cf": p_cf,
            "denominazione": p_den,
            "forma_giuridica": (r.get("Partecipata Forma Giuridica") or "").strip(),
            "stato_giuridico": (r.get("Partecipata Stato Giuridico") or "").strip(),
            "regione": (r.get("Partecipata Regione Sede") or "").strip(),
            "provincia": (r.get("Partecipata Provincia Sede") or "").strip(),
            "comune": (r.get("Partecipata Comune Sede") or "").strip(),
            "nazione": (r.get("Partecipata Nazione") or "").strip(),
            "settore": (r.get("Partecipata Settore Attività") or "").strip(),
            "ateco": (r.get("Partecipata Divisione ATECO") or "").strip(),
            "quotata": (r.get("Emittente Azioni Quotate") or "").strip(),
            "addetti": parse_num(r.get("Partecipata Numero di addetti")),
            "patrimonio_netto": parse_num(r.get("Partecipata Patrimonio Netto - CO.E.P.")),
            "risultato_coep": parse_num(r.get("Partecipata Risultato d'esercizio - CO.E.P.")),
            "valore_produzione": parse_num(r.get("Partecipata Valore della produzione - CO.E.P.")),
            "costo_produzione": parse_num(r.get("Partecipata Costo della produzione - CO.E.P.")),
            "costo_personale": parse_num(r.get("Partecipata Costo del personale - CO.E.P.")),
            "ris_2023": parse_num(r.get("Risultato d'esercizio 2023")),
            "fatt_2023": parse_num(r.get("Fatturato 2023")),
            "ris_2022": parse_num(r.get("Risultato d'esercizio 2022")),
            "fatt_2022": parse_num(r.get("Fatturato 2022")),
            "ris_2021": parse_num(r.get("Risultato d'esercizio 2021")),
            "fatt_2021": parse_num(r.get("Fatturato 2021")),
            "ris_2020": parse_num(r.get("Risultato d'esercizio 2020")),
            "ris_2019": parse_num(r.get("Risultato d'esercizio 2019")),
            "nr_amministratori": parse_num(r.get("Nr. amministratori")),
            "nr_organo_controllo": parse_num(r.get("Nr. componenti organo di controllo")),
        }
    else:
        # Fill missing numeric fields if another shareholder row has them
        rec = part_records[p_key]
        for field, col in [
            ("addetti", "Partecipata Numero di addetti"),
            ("patrimonio_netto", "Partecipata Patrimonio Netto - CO.E.P."),
            ("risultato_coep", "Partecipata Risultato d'esercizio - CO.E.P."),
            ("valore_produzione", "Partecipata Valore della produzione - CO.E.P."),
            ("costo_personale", "Partecipata Costo del personale - CO.E.P."),
            ("ris_2023", "Risultato d'esercizio 2023"),
            ("fatt_2023", "Fatturato 2023"),
            ("ris_2022", "Risultato d'esercizio 2022"),
            ("ris_2021", "Risultato d'esercizio 2021"),
            ("ris_2020", "Risultato d'esercizio 2020"),
            ("ris_2019", "Risultato d'esercizio 2019"),
        ]:
            if rec[field] is None or rec[field] == 0.0:
                v = parse_num(r.get(col))
                if v is not None and (rec[field] is None or v != 0.0):
                    rec[field] = v

# Aggregate unique partecipate stats
in_perdita_coep = 0
in_utile_coep = 0
in_pareggio_coep = 0
perdite_totali_coep = 0.0
utili_totali_coep = 0.0
risultato_netto_aggregato_coep = 0.0
valore_produzione_totale = 0.0
addetti_totali = 0.0
count_con_coep = 0
count_con_addetti = 0
perdite_ricorrenti_3anni = 0
perdite_ricorrenti_4_su_5 = 0
zero_addetti_attive = 0
piu_amm_che_addetti = 0

shortlist_perdite = []
shortlist_grandi_tpl_rifiuti_idrico = []

for p_key, rec in part_records.items():
    part_by_reg[rec["regione"] or "N/D"] += 1
    part_by_stato[rec["stato_giuridico"] or "N/D"] += 1
    part_by_forma[rec["forma_giuridica"] or "N/D"] += 1

    holders = part_holders[p_key]
    quota_pub_diretta = sum(h["quota"] for h in holders if h["quota"] is not None)
    oneri_dichiarati = [h["oneri_impegnati"] for h in holders if h["oneri_impegnati"] is not None]
    # Campo vuoto alla fonte: resta mancante, non diventa zero.
    oneri_tot = sum(oneri_dichiarati) if oneri_dichiarati else None
    rec["n_enti_soci"] = len(set(h["amm_cf"] for h in holders if h["amm_cf"]))
    rec["quota_pubblica_diretta_somma_pct"] = round(min(quota_pub_diretta, 100.0), 2)
    rec["oneri_impegnati_pa_2023_eur"] = round(oneri_tot, 2) if oneri_tot is not None else None

    ris = rec["risultato_coep"]
    if ris is not None:
        count_con_coep += 1
        risultato_netto_aggregato_coep += ris
        if ris < 0:
            in_perdita_coep += 1
            perdite_totali_coep += ris
        elif ris > 0:
            in_utile_coep += 1
            utili_totali_coep += ris
        else:
            in_pareggio_coep += 1

    if rec["valore_produzione"] is not None and rec["cf"] not in VALORE_PRODUZIONE_ANOMALO:
        valore_produzione_totale += rec["valore_produzione"]
    if rec["addetti"] is not None:
        count_con_addetti += 1
        addetti_totali += rec["addetti"]
        if rec["addetti"] == 0 and rec["stato_giuridico"].lower() == "attiva":
            zero_addetti_attive += 1
        if rec["nr_amministratori"] is not None and rec["nr_amministratori"] > rec["addetti"] and rec["stato_giuridico"].lower() == "attiva":
            piu_amm_che_addetti += 1

    # Check multi-year losses (2019-2023)
    hist = [rec["ris_2023"], rec["ris_2022"], rec["ris_2021"], rec["ris_2020"], rec["ris_2019"]]
    valid_hist = [x for x in hist if x is not None]
    neg_hist = [x for x in valid_hist if x < 0]
    if len(valid_hist) >= 3 and all(x is not None and x < 0 for x in hist[:3]):
        perdite_ricorrenti_3anni += 1
    if len(valid_hist) >= 4 and len(neg_hist) >= 4:
        perdite_ricorrenti_4_su_5 += 1

    # Shortlist: biggest losses among non-listed companies in Italy
    if ris is not None and ris < -1_000_000 and rec["quotata"] != "SI":
        shortlist_perdite.append({
            "denominazione": rec["denominazione"],
            "cf": rec["cf"],
            "regione": rec["regione"],
            "comune": rec["comune"],
            "stato_giuridico": rec["stato_giuridico"],
            "ateco": rec["ateco"],
            "n_enti_soci": rec["n_enti_soci"],
            "quota_pubblica_diretta_somma_pct": rec["quota_pubblica_diretta_somma_pct"],
            "addetti": rec["addetti"],
            "valore_produzione_eur": rec["valore_produzione"],
            "risultato_esercizio_eur": ris,
            "patrimonio_netto_eur": rec["patrimonio_netto"],
            "oneri_impegnati_pa_eur": rec["oneri_impegnati_pa_2023_eur"],
            "anni_in_perdita_su_5": len(neg_hist) if valid_hist else None
        })

shortlist_perdite.sort(key=lambda x: x["risultato_esercizio_eur"])

# Also extract MEF 2023 records for our 15 target companies by CF or name match
target_keywords = [
    ("ATAC Roma", "06341981006"),
    ("ATM Milano", "97230720159"),
    ("GTT Torino", "08555280018"),
    ("TPER Bologna", "03182161202"),
    ("AMIU Genova", "03818890109"),
    ("AMT Genova", "03783930104"),
    ("AVM Venezia", "03096680271"),
    ("Alia Servizi Ambientali", "04855090488"),
    ("Abbanoa Sardegna", "02934390929"),
    ("AMTAB Bari", "06010490727"),
    ("SMAT Torino", "07937540016"),
    ("ATAM Reggio Calabria", "80002070805"),
    ("ABC Napoli", "07679350632"),
    ("Start Romagna", "03836450407"),
    ("Trentino Trasporti", "01807370224"),
]
mef_perimetro_15 = []
for label, cf in target_keywords:
    rec = part_records.get(cf)
    if rec:
        mef_perimetro_15.append({
            "label": label,
            "cf": cf,
            "denominazione_mef": rec["denominazione"],
            "regione": rec["regione"],
            "n_enti_soci": rec["n_enti_soci"],
            "quota_pubblica_diretta_somma_pct": rec["quota_pubblica_diretta_somma_pct"],
            "addetti_2023": rec["addetti"],
            "valore_produzione_2023_eur": rec["valore_produzione"],
            "risultato_coep_2023_eur": rec["risultato_coep"],
            "patrimonio_netto_2023_eur": rec["patrimonio_netto"],
            "oneri_impegnati_pa_2023_eur": rec["oneri_impegnati_pa_2023_eur"],
        })

# Top 25 largest non-listed public companies by valore_produzione
top_valore_prod = sorted(
    [
        {
            "denominazione": r["denominazione"],
            "cf": r["cf"],
            "regione": r["regione"],
            "ateco": r["ateco"],
            "n_enti_soci": r["n_enti_soci"],
            "quota_pubblica_diretta_somma_pct": r["quota_pubblica_diretta_somma_pct"],
            "addetti": r["addetti"],
            "valore_produzione_eur": r["valore_produzione"],
            "risultato_esercizio_eur": r["risultato_coep"],
            "patrimonio_netto_eur": r["patrimonio_netto"],
            "oneri_impegnati_pa_eur": r["oneri_impegnati_pa_2023_eur"],
        }
        for r in part_records.values()
        if r["valore_produzione"] is not None and r["quotata"] != "SI" and r["cf"] not in VALORE_PRODUZIONE_ANOMALO
    ],
    key=lambda x: x["valore_produzione_eur"],
    reverse=True
)[:25]

amm_by_cat_unique = Counter(v["categoria"] for v in amm_set.values())
amm_by_reg_unique = Counter(v["regione"] for v in amm_set.values())

summary = {
    "fonte": {
        "titolare": "Ministero dell'Economia e delle Finanze - Dipartimento dell'Economia",
        "titolo": "Open Data Partecipazioni delle Pubbliche Amministrazioni - Rilevazione al 31/12/2023",
        "url_csv": "https://www.de.mef.gov.it/modules/documenti_it/attivo_patrimonio/partecipazioni_2023/dati_partecipazioni_anno_2023.csv",
        "url_pagina": "https://www.de.mef.gov.it/it/attivita_istituzionali/partecipazioni_pubbliche/open_data_partecipazioni/dati_partecipazioni_2023.html",
        "url_dizionario": "https://www.de.mef.gov.it/export/sites/sitode/modules/documenti_it/attivo_patrimonio/partecipazioni_2023/Dizionario_Partecipazioni-dati-2023.pdf",
        "licenza": "CC BY 4.0 IT",
        "data_riferimento": "2023-12-31",
        "data_accesso": "2026-12-22",
        "sha256_csv": sha,
        "righe_csv_totali": len(rows),
        "colonne_csv": len(fieldnames or []),
    },
    "universo_complessivo": {
        "partecipazioni_dichiarate_righe": len(rows),
        "amministrazioni_socie_uniche": len(amm_set),
        "organismi_partecipati_unici": len(part_records),
        "organismi_con_bilancio_coep_valorizzato": count_con_coep,
        "organismi_in_utile_coep": in_utile_coep,
        "organismi_in_perdita_coep": in_perdita_coep,
        "organismi_in_pareggio_coep": in_pareggio_coep,
        "quota_organismi_in_perdita_pct": round(100.0 * in_perdita_coep / count_con_coep, 2) if count_con_coep else None,
        "risultato_netto_aggregato_coep_eur": round(risultato_netto_aggregato_coep, 2),
        "somma_utili_coep_eur": round(utili_totali_coep, 2),
        "somma_perdite_coep_eur": round(perdite_totali_coep, 2),
        "valore_produzione_aggregato_coep_eur": round(valore_produzione_totale, 2),
        "addetti_totali_dichiarati": int(round(addetti_totali)),
        "organismi_con_addetti_valorizzati": count_con_addetti,
        "societa_attive_con_zero_addetti": zero_addetti_attive,
        "societa_attive_con_piu_amministratori_che_addetti": piu_amm_che_addetti,
        "organismi_in_perdita_3_anni_consecutivi_2021_2023": perdite_ricorrenti_3anni,
        "valore_produzione_esclusi_per_anomalia": VALORE_PRODUZIONE_ANOMALO,
        "nota_perdite_ricorrenti": "Conteggio su tutti gli organismi con almeno 4 risultati dichiarati. Il MEF ne pubblica 196 su 2.833 societa (Tabella III.7) con un perimetro piu stretto: vedi mef_perdite_ricorrenti_2019_2023.json.",
        "organismi_in_perdita_almeno_4_su_5_anni_2019_2023": perdite_ricorrenti_4_su_5,
        "totale_oneri_impegnati_pa_2023_eur": round(total_oneri_impegnati, 2),
        "totale_oneri_pagati_competenza_2023_eur": round(total_oneri_pagati_comp, 2),
        "totale_oneri_pagati_residui_2023_eur": round(total_oneri_pagati_res, 2),
        "righe_con_oneri_impegnati_valorizzati": rows_with_oneri,
    },
    "distribuzione_stato_giuridico_organismi": dict(part_by_stato.most_common()),
    "distribuzione_forma_giuridica_top15": dict(part_by_forma.most_common(15)),
    "distribuzione_regione_organismi": dict(part_by_reg.most_common()),
    "distribuzione_categoria_enti_soci_unici": dict(amm_by_cat_unique.most_common(15)),
    "distribuzione_regione_enti_soci_unici": dict(amm_by_reg_unique.most_common()),
    "esito_ricognizione_tusp_righe": dict(esito_ricognizione.most_common()),
    "modalita_razionalizzazione_righe": dict(modalita_raz.most_common(15)),
    "top_25_perdite_non_quotate_2023": shortlist_perdite[:25],
    "top_25_valore_produzione_non_quotate_2023": top_valore_prod,
    "riscontro_mef_2023_su_perimetro_bilanci": mef_perimetro_15,
}

OUT_PATH.write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
print("SAVED:", OUT_PATH)
print(json.dumps(summary["universo_complessivo"], indent=2, ensure_ascii=False))
print("\nTOP 10 PERDITE NON QUOTATE:")
for x in summary["top_25_perdite_non_quotate_2023"][:10]:
    print(f"  {x['denominazione']} ({x['regione']}) | Ris: {x['risultato_esercizio_eur']:,.0f} | VP: {x['valore_produzione_eur'] or 0:,.0f} | Addetti: {x['addetti']}")
print("\nPERIMETRO 15 MATCHED IN MEF:", len(mef_perimetro_15))
for x in mef_perimetro_15:
    print(f"  {x['label']}: {x['denominazione_mef']} | VP23={x['valore_produzione_2023_eur']} | Ris23={x['risultato_coep_2023_eur']} | OneriPA={x['oneri_impegnati_pa_2023_eur']}")
