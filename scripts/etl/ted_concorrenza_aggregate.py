#!/usr/bin/env python3
"""Aggrega gli avvisi TED italiani scaricati da ted_concorrenza_fetch.py e ted_requisiti_fetch.py
in indicatori sulla concorrenza (offerte ricevute per lotto, criterio di aggiudicazione, peso del prezzo,
criteri di selezione dichiarati nei bandi). Scrive un JSON di righe pronte per la tabella indicatori.

Uso: python3 ted_concorrenza_aggregate.py --can ted_can_ita.jsonl --cn ted_cn_ita_requisiti.jsonl --out ted_indicatori.json
"""
import argparse, json, re, statistics
from collections import defaultdict

NATURA = {"works": "Lavori", "supplies": "Forniture", "services": "Servizi"}
PROC = {"open": "Aperta", "restricted": "Ristretta", "neg-w-call": "Competitiva con negoziazione",
        "neg-wo-call": "Negoziata senza bando", "comp-dial": "Dialogo competitivo", "innovation": "Partenariato per l'innovazione",
        "oth-single": "Altra procedura a una fase", "oth-mult": "Altra procedura a più fasi"}
BUYER = {"la": "Ente locale", "ra": "Regione o ente regionale", "cga": "Amministrazione centrale",
         "body-pl": "Organismo di diritto pubblico", "body-pl-la": "Organismo di diritto pubblico locale",
         "body-pl-ra": "Organismo di diritto pubblico regionale", "body-pl-cga": "Organismo di diritto pubblico centrale",
         "pub-undert": "Impresa pubblica", "pub-undert-la": "Impresa pubblica locale", "pub-undert-ra": "Impresa pubblica regionale",
         "pub-undert-cga": "Impresa pubblica centrale", "spec-rights-entity": "Ente con diritti speciali o esclusivi",
         "def-cont": "Difesa", "int-org": "Organizzazione internazionale", "eu-ins-bod-ag": "Istituzione UE",
         "grp-p-aut": "Gruppo di autorità pubbliche", "org-sub": "Soggetto sovvenzionato", "rl-aut": "Autorità regionale o locale"}
AREA = {"ITC": "Nord Ovest", "ITH": "Nord Est", "ITI": "Centro", "ITF": "Sud", "ITG": "Isole"}
FASCE = [(40000, "< 40 mila"), (150000, "40-150 mila"), (1000000, "150 mila-1 mln"), (5000000, "1-5 mln"), (25000000, "5-25 mln"), (float("inf"), ">= 25 mln")]

def first(v):
    if isinstance(v, list): return v[0] if v else None
    return v

def fascia(x):
    if x is None: return "n.d."
    for lim, lab in FASCE:
        if x < lim: return lab
    return "n.d."  # NaN: nessuna fascia

def buyer_group(code):
    if not code: return "n.d."
    lab = BUYER.get(code)
    if lab: return lab
    return "Altro"

def year(n): return (n.get("publication-date") or "")[:4]

def lots_offers(n):
    vals = n.get("BT-759-LotResult") or []
    types = n.get("BT-760-LotResult") or []
    out = []
    for v, t in zip(vals, types):
        if t == "tenders":
            try: out.append(int(float(v)))
            except (TypeError, ValueError): pass  # numero di offerte non leggibile: il lotto non entra nel conteggio
    return out

def criterio(n):
    t = set(n.get("award-criterion-type-lot") or [])
    if not t: return "n.d."
    if t == {"price"}: return "Solo prezzo"
    if t == {"cost"} or t == {"price", "cost"}: return "Solo prezzo o costo"
    return "Qualità e prezzo"

def price_weight(n):
    lots = n.get("BT-137-Lot") or []
    if len(lots) != 1: return None
    types = n.get("award-criterion-type-lot") or []
    nums = n.get("award-criterion-number-lot") or []
    wt = set(n.get("award-criterion-number-weight-lot") or [])
    if not types or len(types) != len(nums) or not wt or not wt <= {"per-exa", "poi-exa", "dec-exa"}: return None
    try: nums = [float(x) for x in nums]
    except (TypeError, ValueError): return None
    tot = sum(nums)
    if tot <= 0: return None
    p = sum(x for x, t in zip(nums, types) if t in ("price", "cost"))
    return 100.0 * p / tot

def pw_band(p):
    if p >= 99.999: return "100 (solo prezzo)"
    if p < 19.999: return "meno di 20"
    if p <= 20.001: return "20"
    if p < 29.999: return "tra 20 e 30"
    if p <= 30.001: return "30"
    return "tra 30 e 100"

def stats(xs):
    if not xs: return None
    s = sorted(xs)
    return {"n": len(s), "uno": sum(1 for x in s if x == 1), "media": sum(s) / len(s), "mediana": statistics.median(s),
            "max3": sum(1 for x in s if x <= 3)}

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--can", required=True); ap.add_argument("--cn"); ap.add_argument("--out", required=True)
    a = ap.parse_args()
    rows = []
    def add(ind, periodo, dim, cat, val, unita, n_base=None, nota=None, sotto=""):
        rows.append({"indicatore": ind, "periodo": periodo, "dimensione": dim, "categoria": cat, "sottocategoria": sotto,
                     "valore": None if val is None else round(val, 4), "unita": unita, "n_base": n_base, "nota": nota})

    groups = defaultdict(list)       # (dim, cat, year) -> offers per lot
    crit_n = defaultdict(lambda: [0, 0])  # (dim,cat,year) -> [solo prezzo, totale]
    pw = defaultdict(list)
    cov = defaultdict(lambda: [0, 0])  # year -> [notices with counts, notices]
    seen = set(); n_tot = 0
    with open(a.can) as f:
        for line in f:
            n = json.loads(line)
            pn = n.get("publication-number")
            if pn in seen: continue
            seen.add(pn); n_tot += 1
            y = year(n)
            proc = n.get("procedure-type") or "n.d."
            nat = NATURA.get(n.get("contract-nature-main-proc"), "n.d.")
            fa = any(x not in (None, "none") for x in (n.get("framework-agreement-lot") or []))
            try:
                val = float(n["result-value-notice"]) if n.get("result-value-notice") and (n.get("result-value-cur-notice") in (None, "EUR")) else None
            except (TypeError, ValueError): val = None
            subdiv = first(n.get("place-of-performance-subdiv-lot")) or ""
            area = AREA.get(subdiv[:3], "n.d.")
            buyer = buyer_group(first(n.get("buyer-legal-type")))
            crit = criterio(n)
            offers = lots_offers(n)
            cov[y][1] += 1
            if offers: cov[y][0] += 1
            # concorrenza: si escludono le negoziate senza bando (nessuna gara pubblicata)
            if proc != "neg-wo-call" and offers:
                for yy in (y, "2024-2026"):
                    keys = [("totale", "Tutte"), ("natura", nat), ("procedura", PROC.get(proc, proc)),
                            ("area", area), ("tipo_committente", buyer), ("criterio", crit),
                            ("accordo_quadro", "Accordo quadro" if fa else "Contratto singolo")]
                    for k in keys:
                        groups[(k[0], k[1], yy)].extend(offers)
                    if len(n.get("BT-137-Lot") or []) == 1:
                        # la fascia di valore si calcola solo sugli avvisi a lotto unico, dove valore e offerte coincidono
                        groups[("fascia_valore_lotto_unico", fascia(val), yy)].extend(offers)
                    if not fa:
                        groups[("totale_senza_aq", "Tutte", yy)].extend(offers)
                        groups[("natura_senza_aq", nat, yy)].extend(offers)
            if crit != "n.d." and proc != "neg-wo-call":
                for yy in (y, "2024-2026"):
                    for k in [("totale", "Tutte"), ("natura", nat)]:
                        c = crit_n[(k[0], k[1], yy)]; c[1] += 1
                        if crit.startswith("Solo"): c[0] += 1
            p = price_weight(n)
            if p is not None:
                for yy in (y, "2024-2026"):
                    pw[("totale", "Tutte", yy)].append(p); pw[("natura", nat, yy)].append(p)

    NOTE_OFF = "Avvisi TED di aggiudicazione con committente italiano; per lotto, offerte ricevute dichiarate (BT-759, tipo tenders). Escluse le procedure negoziate senza bando."
    for (dim, cat, yy), xs in sorted(groups.items()):
        s = stats(xs)
        if not s or s["n"] < 30: continue
        add("lotti_con_una_sola_offerta", yy, dim, cat, 100 * s["uno"] / s["n"], "%", s["n"], NOTE_OFF)
        add("offerte_per_lotto_media", yy, dim, cat, s["media"], "offerte", s["n"], NOTE_OFF)
        add("offerte_per_lotto_mediana", yy, dim, cat, s["mediana"], "offerte", s["n"], NOTE_OFF)
        add("lotti_con_al_massimo_tre_offerte", yy, dim, cat, 100 * s["max3"] / s["n"], "%", s["n"], NOTE_OFF)
    for (dim, cat, yy), (sp, tot) in sorted(crit_n.items()):
        if tot < 30: continue
        add("avvisi_aggiudicati_solo_sul_prezzo", yy, dim, cat, 100 * sp / tot, "%", tot,
            "Avvisi in cui tutti i criteri di aggiudicazione sono di tipo prezzo o costo. Escluse le negoziate senza bando.")
    for (dim, cat, yy), xs in sorted(pw.items()):
        if len(xs) < 30: continue
        add("peso_prezzo_mediano", yy, dim, cat, statistics.median(xs), "% del punteggio", len(xs),
            "Avvisi a lotto unico con pesi numerici dei criteri. Peso del prezzo = punti del prezzo sul totale.")
        bands = defaultdict(int)
        for x in xs: bands[pw_band(x)] += 1
        for b, c in bands.items():
            add("distribuzione_peso_prezzo", yy, dim, cat, 100 * c / len(xs), "% avvisi", len(xs), "Quota di avvisi per fascia di peso del prezzo.", sotto=b)
    for y, (w, t) in sorted(cov.items()):
        add("copertura_offerte_dichiarate", y, "totale", "Tutte", 100 * w / t if t else None, "% avvisi", t,
            "Quota di avvisi di aggiudicazione che riportano il numero di offerte ricevute.")
        add("avvisi_aggiudicazione_analizzati", y, "totale", "Tutte", t, "avvisi", t, None)

    if a.cn:
        req = defaultdict(lambda: defaultdict(int)); seen = set()
        RX = {
            "rinvio_al_disciplinare": re.compile(r"(si rinvia|si rimanda|rimanda|rinvio|v\.|vedi|come da|indicat\w+ nel|previst\w+ (nel|dal)|di cui al).{0,60}(disciplinar|document|capitolat|bando|lettera di invito)", re.I),
            "esperienza_analoga": re.compile(r"analog|(servizi|forniture|lavori|prestazioni) (similari|simili|identic)|stessa tipologia|medesima tipologia", re.I),
            "fatturato": re.compile(r"fatturat", re.I),
            "committenti_pubblici": re.compile(r"(pubblic\w+ amministrazion|enti pubblici|committent\w+ pubblic|stazion\w+ appaltant|amministrazion\w+ pubblic|aziende sanitarie|enti del servizio sanitario)", re.I),
            "certificazione_qualita": re.compile(r"\bISO\b|UNI EN|certificazion", re.I),
            "attestazione_soa": re.compile(r"\bSOA\b", re.I),
        }
        with open(a.cn) as f:
            for line in f:
                n = json.loads(line)
                pn = n.get("publication-number")
                if pn in seen: continue
                seen.add(pn)
                nat = NATURA.get(n.get("contract-nature-main-proc"), "n.d.")
                crit = set(n.get("selection-criterion-lot") or [])
                txts = (n.get("selection-criterion-description-lot") or {}).get("ita", []) if isinstance(n.get("selection-criterion-description-lot"), dict) else []
                text = " ".join(txts)
                for cat in ("Tutte", nat):
                    r = req[cat]; r["bandi"] += 1
                    if crit: r["con_criteri"] += 1
                    if "tp-abil" in crit: r["capacita_tecnica"] += 1
                    if "ef-stand" in crit: r["capacita_economica"] += 1
                    if "sui-act" in crit: r["idoneita"] += 1
                    if text.strip():
                        r["con_testo"] += 1
                        if len(text) < 400 and RX["rinvio_al_disciplinare"].search(text): r["solo_rinvio"] += 1
                        for k, rx in RX.items():
                            if k != "rinvio_al_disciplinare" and rx.search(text): r[k] += 1
                        if RX["esperienza_analoga"].search(text) and RX["committenti_pubblici"].search(text):
                            r["analoga_e_pubblici"] += 1
                            if not re.search(r"privat", text, re.I): r["analoga_solo_pubblici"] += 1
        NOTE_REQ = "Bandi TED 2025 con committente italiano. I codici vengono dal campo eForms dei criteri di selezione; le parole chiave dal testo libero dei requisiti. È un segnale, non una misura: spesso il bando rinvia al disciplinare."
        for cat, r in req.items():
            b = r["bandi"]; t = r["con_testo"] or 1
            add("bandi_analizzati", "2025", "natura", cat, b, "bandi", b, NOTE_REQ)
            for k, lab in [("con_criteri", "bandi_con_criteri_di_selezione"), ("capacita_tecnica", "bandi_con_requisiti_capacita_tecnica"),
                           ("capacita_economica", "bandi_con_requisiti_capacita_economica"), ("idoneita", "bandi_con_requisiti_idoneita")]:
                add(lab, "2025", "natura", cat, 100 * r[k] / b, "% bandi", b, NOTE_REQ)
            add("bandi_con_testo_requisiti", "2025", "natura", cat, 100 * r["con_testo"] / b, "% bandi", b, NOTE_REQ)
            for k, lab in [("solo_rinvio", "testo_requisiti_solo_rinvio_ai_documenti"), ("esperienza_analoga", "testo_requisiti_esperienza_analoga"),
                           ("fatturato", "testo_requisiti_fatturato"), ("committenti_pubblici", "testo_requisiti_cita_committenti_pubblici"),
                           ("analoga_e_pubblici", "testo_requisiti_esperienza_analoga_e_committenti_pubblici"),
                           ("analoga_solo_pubblici", "testo_requisiti_esperienza_analoga_senza_citare_privati"),
                           ("certificazione_qualita", "testo_requisiti_certificazioni"), ("attestazione_soa", "testo_requisiti_soa")]:
                add(lab, "2025", "natura", cat, 100 * r[k] / t, "% bandi con testo", r["con_testo"], NOTE_REQ)
    for r in rows: r["fonte_id"] = "ted_bandi_2025" if r["periodo"] == "2025" and (r["indicatore"].startswith("bandi") or r["indicatore"].startswith("testo")) else "ted_aggiudicazioni"
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump({"avvisi_aggiudicazione": n_tot, "righe": rows}, f, ensure_ascii=False, indent=1)
    print("avvisi", n_tot, "righe", len(rows))

if __name__ == "__main__":
    main()
