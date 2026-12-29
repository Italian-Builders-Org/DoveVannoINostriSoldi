#!/usr/bin/env python3
"""Conti di Palazzo Chigi: rendiconti 2014-2025, previsione 2026-2028, personale, affitti, incarichi.

Legge i file pubblicati dalla Presidenza del Consiglio (Amministrazione trasparente)
e scrive due documenti, con gli importi in centesimi:

- palazzo-chigi.json: totali per anno, entrate, strutture, missioni, categorie, voci seguite nel tempo,
  previsione, personale, affitti e incarichi;
- palazzo-chigi-capitoli.json: ogni capitolo di spesa con gli importi di ogni anno.

Lo script si ferma se un file cambia hash, se un capitolo non quadra, se compare una struttura
o una missione non censita, o se entrate e stanziamenti finali non coincidono.

Uso:
  python3 scripts/etl/palazzo_chigi.py --scarica DIR
  python3 scripts/etl/palazzo_chigi.py --fonti DIR --out src/data/generated [--righe DIR]
"""
from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import json
import re
import subprocess
import time
import unicodedata
from collections import Counter, defaultdict
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen

ANNI = tuple(range(2014, 2026))
PREVISIONE = (2026, 2027, 2028)
SPEC = Path(__file__).resolve().parent / "specs/palazzo-chigi.source.json"

# Ordine degli importi di ogni capitolo, in centesimi.
IMPORTI = ("iniziale", "definitivo", "pagatoCompetenza", "rimastoCompetenza", "economie",
           "residuiIniziali", "pagatoResidui", "rimastoResidui", "economieResidui")
COLONNE = (r"^Stanziamento Iniziale di Comp", r"^Stanziamento Definitivo Comp", r"^Pagato in C/C", r"^Rimasto da Pagare C/?C",
           r"^Economie .*C/C", r"^Residui Accertati", r"^Pagato in C/R", r"^Rimasto da Pagare C/?R", r"^Economie .*C/R")

# Il codice del centro di responsabilità è stato riusato negli anni: la chiave è il nome.
STRUTTURE = {
    "segretariato": ("Segretariato generale", "SEGRETARIATO GENERALE"),
    "protezione-civile": ("Protezione civile", "PROTEZIONE CIVILE"),
    "spazio": ("Politiche spaziali e aerospaziali", "POLITICHE SPAZIALI E AEROSPAZIALI"),
    "giovani": ("Politiche giovanili e Servizio civile", "GIOVENTU'", "GIOVENTU' E SERVIZIO CIVILE NAZIONALE", "POLITICHE GIOVANILI E SERVIZIO CIVILE UNIVERSALE"),
    "disabilita": ("Politiche per le persone con disabilità", "POLITICHE IN FAVORE DELLE PERSONE CON DISABILITA'"),
    "editoria": ("Informazione ed editoria", "INFORMAZIONE ED EDITORIA"),
    "sport": ("Sport", "SPORT"),
    "affari-regionali": ("Affari regionali e autonomie", "AFFARI REGIONALI AUTONOMIE E SPORT", "AFFARI REGIONALI E AUTONOMIE"),
    "coesione": ("Politiche di coesione", "POLITICHE DI COESIONE", "POLITICHE DI COESIONE E PER IL SUD"),
    "famiglia": ("Politiche per la famiglia", "POLITICHE PER LA FAMIGLIA"),
    "pari-opportunita": ("Pari opportunità", "PARI OPPORTUNITA'"),
    "casa-italia": ("Casa Italia", "CASA ITALIA"),
    "digitale": ("Trasformazione digitale", "INNOVAZIONE TECNOLOGICA E TRASFORMAZIONE DIGITALE"),
    "funzione-pubblica": ("Funzione pubblica", "FUNZIONE PUBBLICA"),
    "antidroga": ("Politiche antidroga", "POLITICHE ANTIDROGA"),
    "programmazione-economica": ("Programmazione economica", "PROGRAMMAZIONE E COORDINAMENTO DELLA POLITICA ECONOMICA"),
    "mare": ("Politiche del mare", "POLITICHE DEL MARE"),
    "europa": ("Affari europei", "AFFARI EUROPEI", "POLITICHE EUROPEE", "POLITICHE EUROPPE"),
    "programma-governo": ("Programma di governo", "ATTUAZIONE DEL PROGRAMMA DI GOVERNO", "PROGRAMMA DI GOVERNO"),
    "parlamento": ("Rapporti con il Parlamento", "RAPPORTI CON IL PARLAMENTO"),
    "riforme": ("Riforme istituzionali", "RIFORME ISTITUZIONALI"),
    "sud": ("Politiche per il Sud", "POLITICHE PER IL SUD"),
    "aree-urbane": ("Economie territoriali e aree urbane", "SVILUPPO DELLE ECONOMIE TERRITORIALI E DELLE AREE URBANE"),
    "integrazione": ("Integrazione", "INTEGRAZIONE"),
    "conferenza": ("Conferenza Stato-Regioni", "CONFERENZA STATO REGIONE"),
}
STRUTTURA_DI = {nome: chiave for chiave, nomi in STRUTTURE.items() for nome in nomi[1:]}

MISSIONI = {1: "Organi costituzionali e Presidenza del Consiglio", 3: "Relazioni finanziarie con le autonomie", 4: "L'Italia in Europa e nel mondo",
            8: "Soccorso civile", 11: "Competitività e sviluppo delle imprese", 15: "Comunicazioni", 17: "Ricerca e innovazione",
            18: "Sviluppo sostenibile e ambiente", 19: "Casa e assetto urbanistico", 24: "Diritti sociali, politiche sociali e famiglia",
            30: "Giovani e sport", 32: "Servizi istituzionali e generali", 33: "Fondi da ripartire"}

# Voci seguite nel tempo: struttura, capitoli e testo che la denominazione deve avere in ogni anno.
VOCI = (
    ("organi-politici", "Stipendi di presidente, vice, ministri senza portafoglio e sottosegretari", {101: r"RETRIBUZIONI CORRISPOSTE PER LEGGE AL PRESIDENTE"}),
    ("affitti", "Affitti e oneri accessori", {195: r"FITTO DI LOCALI"}),
    ("manutenzione", "Manutenzione di immobili, impianti e giardini", {191: r"MANUTENZIONE ORDINARIA DEGLI IMMOBILI"}),
    ("utenze", "Acqua, luce, gas e abbonamenti televisivi", {198: r"UTENZE DI ACQUA"}),
    ("pulizie", "Pulizie e disinfestazione", {199: r"SPESE DI PULIZIA"}),
    ("buoni-pasto", "Buoni pasto", {151: r"BUONI PASTO"}),
    ("auto", "Auto di servizio: noleggio, consumi e manutenzione", {192: r"NOLEGGIO AUTOVETTURE", 194: r"MANUTENZIONE STRAORDINARIA DELLE AUTOVETTURE"}),
    ("voli", "Trasporto aereo per esigenze di Stato", {132: r"TRASPORTO AEREO PER ESIGENZE DI STATO"}),
    ("missioni", "Missioni delle autorità politiche", {108: r"MISSIONI NEL TERRITORIO NAZIONALE.*AUTORITA' POLITICHE"}),
    ("giornali", "Quotidiani e periodici", {128: r"QUOTIDIANI E PERIODICI"}),
    ("rappresentanza", "Spese di rappresentanza", {120: r"^SPESE DI RAPPRESENTANZA"}),
    ("liti", "Liti, arbitraggi e risarcimenti", {173: r"SPESE PER LITI, ARBITRAGGI, RISARCIMENTI"}),
)

# Strutture dell'elenco degli incarichi: i nomi nella fonte cambiano grafia di riga in riga.
INCARICHI = (
    ("Trasformazione digitale", r"trasformazione digitale|innovazione tecnologica|agenda digitale"),
    ("Disabilità", r"disabil"),
    ("Pari opportunità", r"pari opportunit"),
    ("Coesione e Sud", r"coesione|per il sud|\bzes\b"),
    ("Programmazione economica", r"programmazione e il coordinamento|\bdipe\b|\bnars\b"),
    ("Funzione pubblica", r"funzione pubblica|pubblica amministrazione"),
    ("Protezione civile", r"protezione civile"),
    ("Affari regionali", r"affari regionali|\bdara\b|stato-regioni"),
    ("Sisma e ricostruzione", r"sisma|ricostruzione"),
    ("Semplificazione normativa", r"semplificazione"),
    ("Affari giuridici e legislativi", r"giuridici|\bdagl\b|nuvir|impatto della regolament"),
    ("Casa Italia", r"casa italia|^dci$"),
    ("Anniversari ed eventi sportivi", r"anniversari"),
    ("Sport", r"\bsport"),
    ("Antidroga", r"droga"),
    ("Politiche del mare", r"mare\b"),
    ("Spazio", r"spazial"),
    ("Coordinamento amministrativo", r"coordinamento amministrativo|corrdinamento amministrativo"),
    ("Famiglia", r"famiglia"),
    ("Affari europei", r"affari europei"),
    ("Struttura PNRR", r"missione pnrr"),
    ("Segretariato generale", r"segretari\w* generale"),
    ("Sottosegretari alla Presidenza", r"^sottosegretario di stato"),
)


class DatiNonValidi(SystemExit):
    pass


def esigi(condizione, messaggio: str) -> None:
    if not condizione:
        raise DatiNonValidi(f"Palazzo Chigi: {messaggio}")


def testo(v) -> str:
    return "" if v is None else re.sub(r"\s+", " ", str(v)).strip()


def centesimi(v) -> int:
    if v in (None, ""):
        return 0
    try:
        return int((Decimal(str(v)) * 100).quantize(Decimal(1), ROUND_HALF_UP))
    except InvalidOperation:
        raise DatiNonValidi(f"Palazzo Chigi: importo non numerico {v!r}") from None


def intero(v) -> int:
    return int(float(re.sub(r"[^\d.]", "", str(v))))


def fogli(percorso: Path):
    if percorso.read_bytes()[:2] == b"PK":
        import openpyxl
        for ws in openpyxl.load_workbook(percorso, data_only=True, read_only=False).worksheets:
            yield [list(r) for r in ws.iter_rows(values_only=True, max_col=40)]
    else:
        import xlrd
        for ws in xlrd.open_workbook(str(percorso)).sheets():
            yield [ws.row_values(i) for i in range(ws.nrows)]


def colonna(testata: list[str], schema: str) -> int:
    trovate = [i for i, c in enumerate(testata) if re.search(schema, c)]
    esigi(trovate, f"colonna {schema!r} assente")
    return trovate[0]


def struttura(nome: str) -> str:
    n = testo(nome).upper()
    esigi(n in STRUTTURA_DI, f"struttura non censita: {n}")
    return STRUTTURA_DI[n]


def missione(valore) -> int | None:
    """Codice della missione, da «08 - SOCCORSO CIVILE» o dal solo codice; None se la fonte lo lascia vuoto."""
    m = re.match(r"\s*0*(\d+)", testo(valore))
    if not m:
        return None
    codice = int(m[1])
    esigi(codice in MISSIONI, f"missione non censita: {valore}")
    return codice


def frase(maiuscolo: str) -> str:
    """Denominazione in minuscolo con l'iniziale maiuscola, come serve in una tabella."""
    t = testo(maiuscolo).rstrip(".").lower()
    t = re.sub(r"(\w{2,}t)a'(?!\w)", r"\1à", t)
    for a, b in (("proprieta'", "proprietà"), ("gioventu'", "gioventù"), ("schiavitu'", "schiavitù"), ("servitu'", "servitù"), ("eta'", "età"), ("gia'", "già"), ("brazza'", "Brazzà"), ("nonche'", "nonché"), ("piu'", "più"), ("cioe'", "cioè"), ("puo'", "può"),
                 # Refusi di battitura della fonte; nel database resta il testo originale.
                 ("dellostato", "dello stato"), ("internazioale", "internazionale"), ("investimentiin", "investimenti in")):
        t = t.replace(a, b)
    for a, b in PROPRI:
        t = re.sub(a, b, t)
    return t[:1].upper() + t[1:]


PROPRI = tuple((re.compile(rf"\b{re.escape(n.lower())}\b"), n) for n in (
    "Presidenza del Consiglio dei ministri", "Presidente del Consiglio dei ministri", "Presidenza del Consiglio", "Presidente del Consiglio", "dello Stato", "allo Stato", "di Stato",
    "IRAP", "IRPEF", "PNRR", "G7", "G20", "CCNL", "NUVIR", "O.M.R.I", "Unione europea", "RAI", "Poste italiane", "Mattei", "Giacomo Matteotti", "Invitalia", "INAIL", "INPS",
    "Agenzia spaziale europea", "Artemis", "Giubileo", "Italia", "Europa", "Calabria", "Sicilia", "Sardegna", "Campania", "Lazio", "Umbria", "Marche", "Abruzzo", "Molise",
    "Emilia", "Emilia-Romagna", "Roma", "Milano", "Napoli", "Genova", "L'Aquila", "Ischia", "Caivano", "Bagnoli", "Taranto", "Africa", "Ucraina", "Avvocatura dello Stato", "Covid", "Covid-19",
    "Parlamento", "Governo", "Repubblica", "UNESCO", "CONI", "COVID", "MEF", "CIPE", "CIPESS", "SNA", "FORMEZ", "ARAN", "UE", "DPCM", "Banca d'Italia", "Torino", "Chigiana", "IT alert", "LEP", "F.U.P", "Legautonomie", "Special Olympics World Winter Games", "Lombardia", "Veneto", "Toscana",
    "Puglia", "Basilicata", "Liguria", "Piemonte", "Friuli Venezia Giulia", "Trentino", "Alto Adige", "Bolzano", "Trento", "Pescara", "Catania", "Messina", "Palermo", "Venezia", "Bologna", "Firenze",
    "NARS", "NUVV", "DIPE", "CAI", "EXPO", "WADA", "ONU", "SIAE", "ACI", "INAPP", "Foibe", "Shoah", "Golden Power", "EURO", "MES", "ACN", "AGID", "ASI", "ESA", "ISTAT", "Corte europea", "Parlamento europeo", "Corte dei conti", "Consiglio di Stato", "Conferenza Stato"))


def leggi_spese(percorso: Path, anno: int):
    """Righe del rendiconto: struttura, capitolo, denominazione, missione, programma, categoria, COFOG e importi."""
    righe = next(r for r in fogli(percorso) if len(r) > 50)
    inizio = next(i for i, r in enumerate(righe) if any("Esercizio" in testo(c) for c in r))
    testata = [testo(c) for c in righe[inizio]]
    col = {k: colonna(testata, s) for k, s in dict(anno="^Esercizio", cdr="^Centro di Resp", cap="^Numero Cap", nome="^Denominaz", titolo="^Titolo", categoria="^Categoria",
                                                 programma=r"^(Descrizione [Pp]rogramma|Programmi PCM)", cofog=r"^Descrizione Classe").items()}
    col["missione"] = colonna(testata, r"^(Missione|Codice Missione|Missioni PCM)$")
    importi = [colonna(testata, s) for s in COLONNE]
    fuori, visti = [], set()
    for r in righe[inizio + 1:]:
        if not any(testo(c) for c in r):
            continue
        esigi(intero(r[col["anno"]]) == anno, f"esercizio inatteso nel file {anno}")
        v = [centesimi(r[i]) for i in importi]
        cap, s = intero(r[col["cap"]]), struttura(r[col["cdr"]])
        # Le due uguaglianze della contabilità; un centesimo di scarto viene dagli arrotondamenti della fonte.
        esigi(abs(v[1] - v[2] - v[3] - v[4]) <= 1, f"{anno}, capitolo {cap}: stanziamento diverso da pagato, da pagare ed economie")
        esigi(abs(v[5] - v[6] - v[7] - v[8]) <= 1, f"{anno}, capitolo {cap}: residui iniziali non riconciliati")
        esigi((s, cap) not in visti, f"{anno}, capitolo {cap} ripetuto")
        visti.add((s, cap))
        grezza = r[col["missione"]]
        fuori.append(dict(anno=anno, struttura=s, capitolo=cap, nome=testo(r[col["nome"]]), missione=None if testo(grezza) in ("", "0", "0.0", "None") else missione(grezza),
                          programma=testo(r[col["programma"]]) or None, titolo=testo(r[col["titolo"]]) or None, categoria=testo(r[col["categoria"]]) or None,
                          cofog=testo(r[col["cofog"]]) or None, v=v))
    return fuori


def tipo_entrata(capitolo: int, nome: str) -> str:
    if capitolo == 890:
        return "avanzo"
    if capitolo in (810, 814):
        return "restituzioni"
    if re.search(r"RECUPERO ANTICIPAZION", nome.upper()):
        return "giro"
    return "stato"


def leggi_entrate(percorso: Path, anno: int):
    """Capitoli di entrata della Presidenza con lo stanziamento finale di competenza."""
    for righe in fogli(percorso):
        testata = next((i for i, r in enumerate(righe) if len(r) > 2 and testo(r[0]) == "MEF" and testo(r[1]) == "PCM"), None)
        if testata is None:
            continue
        alto, basso = righe[testata - 1], righe[testata]
        etichette, corrente = [], ""
        for a, b in zip(alto, basso):
            corrente = testo(a) or corrente
            etichette.append(f"{corrente} {testo(b)}".lower())
        finali = [i for i, e in enumerate(etichette) if re.search(r"(definitiv|final)", e) and "cassa" not in e.split(") ")[-1].split("definitivo")[-1].replace("(competenza e cassa", "")]
        iniziali = [i for i, e in enumerate(etichette) if re.search(r"inizial", e)]
        esigi(finali and iniziali, f"entrate {anno}: colonne non riconosciute")
        fuori = []
        for r in righe[testata + 1:]:
            codice = re.search(r"\b(\d{3})(?:\.0)?$", testo(r[1]))
            if codice:
                n = testo(r[2]) or "Denominazione assente nella fonte"
                fuori.append(dict(anno=anno, capitolo=int(codice[1]), capitoloMef=testo(r[0]).removesuffix(".0") or None, nome=n, tipo=tipo_entrata(int(codice[1]), n),
                                  iniziale=centesimi(r[iniziali[-1]]), finale=centesimi(r[finali[0]])))
            elif testo(r[2]) and re.match(r"(N\.I\. )?\d{4}", testo(r[0])) and centesimi(r[finali[0]]):
                fuori.append(dict(anno=anno, capitolo=None, capitoloMef=testo(r[0]), nome=testo(r[2]), tipo="stato", iniziale=centesimi(r[iniziali[-1]]), finale=centesimi(r[finali[0]])))
        if len(fuori) > 20:
            return fuori
    raise DatiNonValidi(f"Palazzo Chigi: entrate {anno} illeggibili")


def leggi_previsione(percorso: Path):
    righe = next(r for r in fogli(percorso) if len(r) > 50)
    testata = [testo(c) for c in righe[0]]
    col = {k: colonna(testata, s) for k, s in dict(cdr="^Centro di Resp", cap="^Numero Cap", nome="^Denominaz", missione="^Codice Missione", categoria="^Categoria").items()}
    importi = [colonna(testata, rf"Competenza {a}$") for a in PREVISIONE]
    fuori = []
    for r in righe[1:]:
        if testo(r[col["cap"]]):
            fuori.append(dict(struttura=struttura(r[col["cdr"]]), capitolo=intero(r[col["cap"]]), nome=testo(r[col["nome"]]), missione=missione(r[col["missione"]]),
                              categoria=testo(r[col["categoria"]]) or None, v=[centesimi(r[i]) for i in importi]))
    return fuori


def numero_it(t: str) -> float:
    return float(t.replace(".", "").replace(",", "."))


def leggi_personale(percorso: Path, anno: int):
    """Dal conto annuale: ruolo al 31 dicembre, presenti e costo del lavoro degli ultimi tre anni."""
    t = subprocess.run(["pdftotext", "-layout", str(percorso), "-"], check=True, capture_output=True, text=True).stdout
    ruolo = re.search(r"^ *Totale +([\d.]+) +([\d.]+) +([\d.]+) +[\d.,]+ +[\d.,]+ +[\d.,]+ +[\d.]{9,}", t, re.M)
    costo = re.search(r"Totale costo annuo del lavoro.*?\) +([\d.]{9,}) +([\d.]{9,}) +([\d.]{9,})", t)
    presenti = re.search(r"Totale personale a t\. indeterminato al 31\.12 \(Tab\. 1\) o Valore +([\d.]+) +([\d.]+) +([\d.]+)", t)
    esigi(ruolo and costo and presenti, f"conto annuale {anno} illeggibile")
    return [dict(anno=anno - 2 + i, ruolo=int(numero_it(ruolo[i + 1])), presenti=int(numero_it(presenti[i + 1])), costo=int(numero_it(costo[i + 1])) * 100) for i in range(3)]


def indirizzo(v) -> str:
    return re.sub(r",? ?5$", "", testo(v)) if "Grillo" in testo(v) else testo(v)


def leggi_affitti(percorso: Path, anno: int):
    righe = next(fogli(percorso))
    fuori = []
    for r in righe:
        tipo = testo(r[0])
        if not re.match(r"(Locazione passiva|Indennit)", tipo):
            continue
        importo = r[3] if isinstance(r[3], (int, float)) else None
        mq = re.match(r"([\d.]+(?:,\d+)?)", testo(r[4])) if len(r) > 4 and "Metri" in " ".join(testo(c) for c in righe[1] + righe[2]) else None
        fuori.append(dict(anno=anno, tipo="Affitto" if tipo.startswith("Loc") else "Indennità di occupazione", comune=testo(r[1]).title().replace(" Di ", " di "),
                          indirizzo=indirizzo(r[2]), importo=None if importo is None else centesimi(importo), mq=round(numero_it(mq[1])) if mq else None))
    esigi(fuori, f"affitti {anno} vuoti")
    return fuori


def struttura_incarico(nome: str) -> str:
    n = testo(nome).lower()
    return next((s for s, schema in INCARICHI if re.search(schema, n)), "Altre strutture")


def leggi_incarichi(percorso: Path):
    """Conta gli incarichi dell'elenco in vigore. Nessun nome di persona esce da questa funzione."""
    righe = next(fogli(percorso))
    testata = next(i for i, r in enumerate(righe) if any("Compenso lordo" in testo(c) for c in r))
    k = next(i for i, c in enumerate(righe[testata]) if "Compenso lordo" in testo(c))
    fuori = []
    for r in righe[testata + 1:]:
        if sum(bool(testo(c)) for c in r[:12]) <= 3:
            continue
        compenso = testo(r[k]).lower()
        fuori.append(dict(struttura=struttura_incarico(r[0]), compenso="gratuito" if "grat" in compenso else "retribuito" if re.search(r"[1-9]", compenso) else "non indicato"))
    return fuori


def somma(righe, chiave, misura):
    fuori = defaultdict(int)
    for r in righe:
        fuori[r[chiave]] += misura(r["v"])
    return fuori


def pagato(v):
    return v[2] + v[6]


def quadro(righe_per_anno, chiave, nomi):
    """Per ogni gruppo: pagato, stanziato e impegnato di ogni anno, None quando il gruppo non è nel bilancio."""
    fuori = []
    for codice, nome in nomi:
        per_anno = [[r["v"] for r in righe_per_anno[a] if r[chiave] == codice] for a in ANNI]
        if any(per_anno):
            fuori.append(dict(id=codice, nome=nome, pagato=[sum(map(pagato, v)) if v else None for v in per_anno],
                              stanziato=[sum(x[1] for x in v) if v else None for v in per_anno],
                              impegnato=[sum(x[2] + x[3] for x in v) if v else None for v in per_anno]))
    return sorted(fuori, key=lambda g: (-(g["pagato"][-1] or 0), g["nome"]))


def nomi_storici(coppie):
    """Denominazioni diverse nel tempo, senza le differenze di sola punteggiatura."""
    fuori, ultima = [], None
    for anno, nome in coppie:
        chiave = re.sub(r"[^A-Z0-9]", "", unicodedata.normalize("NFD", nome.upper()))[:70]
        if chiave != ultima:
            fuori.append([anno, frase(nome)])
            ultima = chiave
    return fuori


def capitoli(righe_per_anno, previsione):
    storia = defaultdict(dict)
    for a in ANNI:
        for r in righe_per_anno[a]:
            storia[(r["struttura"], r["capitolo"])][a] = r
    futuri = {(r["struttura"], r["capitolo"]): r for r in previsione}
    fuori = []
    for chiave in sorted(set(storia) | set(futuri), key=lambda k: (list(STRUTTURE).index(k[0]), k[1])):
        anni, futuro = storia.get(chiave, {}), futuri.get(chiave)
        ultimo = futuro or anni[max(anni)]
        nomi = nomi_storici([(a, anni[a]["nome"]) for a in sorted(anni)] + ([(2026, futuro["nome"])] if futuro else []))
        voce = dict(s=chiave[0], c=chiave[1], n=nomi[-1][1], m=ultimo["missione"], k=frase(ultimo["categoria"] or "Non indicata"), v={str(a): anni[a]["v"] for a in sorted(anni)})
        # Missione e categoria degli anni in cui la fonte le indicava diverse da quelle attuali.
        for campo, di in (("mv", lambda r: r["missione"]), ("kv", lambda r: frase(r["categoria"] or "Non indicata"))):
            diverse = {str(a): di(anni[a]) for a in sorted(anni) if di(anni[a]) != voce[campo[0]]}
            if diverse:
                voce[campo] = diverse
        if len(nomi) > 1:
            voce["prima"] = nomi[:-1]
        if futuro:
            voce["p"] = futuro["v"]
        fuori.append(voce)
    return fuori


def voci(righe_per_anno):
    fuori = []
    for chiave, nome, quali in VOCI:
        serie = []
        for a in ANNI:
            trovati = {r["capitolo"]: r for r in righe_per_anno[a] if r["struttura"] == "segretariato" and r["capitolo"] in quali}
            for cap, schema in quali.items():
                esigi(cap in trovati and re.search(schema, trovati[cap]["nome"]), f"{a}: il capitolo {cap} non è più {nome}")
            serie.append(sum(pagato(r["v"]) for r in trovati.values()))
        fuori.append(dict(id=chiave, nome=nome, capitoli=sorted(quali), pagato=serie))
    return fuori


def documenti(cartella: Path, spec: dict):
    f = {x["id"]: cartella / x["nome"] for x in spec["file"]}
    spese = {a: leggi_spese(f[f"spese-{a}"], a) for a in ANNI}
    entrate = [r for a in ANNI for r in leggi_entrate(f[f"entrate-{a}"], a)]
    previsione = leggi_previsione(f["previsione"])
    totali = [dict(anno=a, **dict(zip(IMPORTI, (sum(r["v"][i] for r in spese[a]) for i in range(9))))) for a in ANNI]
    per_tipo = []
    for t in totali:
        c = Counter()
        for r in entrate:
            # Le partite di giro (anticipi ai cassieri) non hanno un corrispettivo tra i capitoli di spesa.
            if r["anno"] == t["anno"] and r["tipo"] != "giro":
                c[r["tipo"]] += r["finale"]
        esigi(abs(sum(c.values()) - t["definitivo"]) <= 1, f"{t['anno']}: entrate {sum(c.values())} e stanziamenti {t['definitivo']} non coincidono")
        per_tipo.append(dict(anno=t["anno"], **{k: c[k] for k in ("stato", "restituzioni", "avanzo")}))
    controllo = spec["controlli"]
    for anno, atteso in controllo["totali"].items():
        t = next(x for x in totali if x["anno"] == int(anno))
        for k, v in atteso.items():
            esigi(t[k] == v, f"{anno}: {k} {t[k]} diverso dalla relazione ufficiale {v}")
    ultimo, avanzo = totali[-1], spec["avanzo"]
    # Sui residui il Prospetto 5 riporta 2 euro in più della somma dei capitoli del file.
    esigi(avanzo["competenza"] == ultimo["economie"] and abs(avanzo["residui"] - ultimo["economieResidui"]) <= 200, "avanzo diverso dal Prospetto 5")
    esigi(avanzo["competenza"] + avanzo["residui"] == avanzo["perenti"] + avanzo["riporti"] + avanzo["libero"], "Prospetto 5 non riconciliato")
    personale = {}
    for a in spec["contiAnnuali"]:
        for r in leggi_personale(f[f"personale-{a}"], a):
            personale.setdefault(r["anno"], r) if a != r["anno"] else personale.update({r["anno"]: r})
    affitti = [r for a in range(2020, 2027) for r in leggi_affitti(f[f"affitti-{a}"], a)]
    incarichi = leggi_incarichi(f["incarichi"])
    conta = Counter((r["struttura"]) for r in incarichi)
    gratis = Counter(r["struttura"] for r in incarichi if r["compenso"] == "gratuito")
    elenco = capitoli(spese, previsione)
    prev_tot = [sum(r["v"][i] for r in previsione) for i in range(3)]
    esigi(prev_tot == controllo["previsione"], f"previsione {prev_tot} diversa dal bilancio approvato")
    prev_s = {k: [0, 0, 0] for k in STRUTTURE}
    for r in previsione:
        for i in range(3):
            prev_s[r["struttura"]][i] += r["v"][i]
    riassunto = dict(
        id="palazzo-chigi", aggiornato=spec["scaricato"], fonti=spec["fonti"], anni=list(ANNI), totali=totali, entrate=per_tipo, avanzo=avanzo,
        strutture=quadro(spese, "struttura", [(k, v[0]) for k, v in STRUTTURE.items()]),
        missioni=quadro(spese, "missione", list(MISSIONI.items()) + [(None, "Voce senza missione nella fonte")]),
        categorie=quadro({a: [dict(r, categoria=frase(r["categoria"] or "Non indicata")) for r in spese[a]] for a in ANNI}, "categoria",
                         [(n, n) for n in sorted({frase(r["categoria"] or "Non indicata") for a in ANNI for r in spese[a]})]),
        voci=voci(spese), previsione=dict(anni=list(PREVISIONE), totale=prev_tot, strutture=[dict(id=k, nome=STRUTTURE[k][0], stanziato=v) for k, v in sorted(prev_s.items(), key=lambda x: -x[1][0]) if any(v)]),
        personale=[personale[a] for a in sorted(personale)], affitti=affitti,
        incarichi=dict(totale=len(incarichi), gratuiti=sum(gratis.values()), nonIndicati=sum(r["compenso"] == "non indicato" for r in incarichi),
                       strutture=[dict(nome=k, incarichi=n, gratuiti=gratis[k]) for k, n in sorted(conta.items(), key=lambda x: (x[0] == "Altre strutture", -x[1], x[0]))]),
        pagamenti=spec["pagamenti"], righe=dict(capitoliAnno=sum(map(len, spese.values())), capitoli=len(elenco), entrate=len(entrate), previsione=len(previsione)))
    dettaglio = dict(id="palazzo-chigi-capitoli", anni=list(ANNI), previsione=list(PREVISIONE), importi=list(IMPORTI), missioni={str(k): v for k, v in MISSIONI.items()},
                     strutture={k: v[0] for k, v in STRUTTURE.items()}, capitoli=elenco)
    grezzi = dict(
        spese=[(r["anno"], r["struttura"], r["capitolo"], r["nome"], r["missione"], r["programma"], r["titolo"], r["categoria"], r["cofog"], *(x / 100 for x in r["v"])) for a in ANNI for r in spese[a]],
        entrate=[(r["anno"], r["capitolo"], r["capitoloMef"], r["nome"], r["tipo"], r["iniziale"] / 100, r["finale"] / 100) for r in entrate],
        previsione=[(r["struttura"], r["capitolo"], r["nome"], r["missione"], r["categoria"], *(x / 100 for x in r["v"])) for r in previsione],
        personale=[(r["anno"], r["ruolo"], r["presenti"], r["costo"] / 100) for _, r in sorted(personale.items())],
        affitti=[(r["anno"], r["tipo"], r["comune"], r["indirizzo"], None if r["importo"] is None else r["importo"] / 100, r["mq"]) for r in affitti],
        incarichi=[(i, r["struttura"], r["compenso"]) for i, r in enumerate(incarichi, 1)])
    return riassunto, dettaglio, grezzi


def verifica_file(cartella: Path, spec: dict) -> None:
    for x in spec["file"]:
        p = cartella / x["nome"]
        esigi(p.is_file(), f"manca {x['nome']}")
        esigi(hashlib.sha256(p.read_bytes()).hexdigest() == x["sha256"], f"{x['nome']} è cambiato rispetto alla versione verificata")


def scarica(cartella: Path, spec: dict) -> None:
    cartella.mkdir(parents=True, exist_ok=True)
    for x in spec["file"]:
        p = cartella / x["nome"]
        if not p.is_file():
            richiesta = Request(quote(x["url"], safe=":/%"), headers={"User-Agent": "open-data-check/1.0"})  # noqa: S310 - solo URL del registro
            for tentativo in range(4):
                try:
                    with urlopen(richiesta, timeout=60) as risposta:  # noqa: S310
                        p.write_bytes(risposta.read())
                    break
                except OSError:  # la fonte chiude a volte la connessione
                    if tentativo == 3:
                        raise
                    time.sleep(3 * (tentativo + 1))
            time.sleep(0.6)


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--scarica", type=Path)
    ap.add_argument("--fonti", type=Path)
    ap.add_argument("--out", type=Path)
    ap.add_argument("--righe", type=Path, help="cartella per le righe complete da caricare nel database")
    a = ap.parse_args(argv)
    spec = json.loads(SPEC.read_text(encoding="utf8"))
    if a.scarica:
        scarica(a.scarica, spec)
        verifica_file(a.scarica, spec)
        return
    esigi(a.fonti and a.out, "indica --fonti e --out")
    verifica_file(a.fonti, spec)
    riassunto, dettaglio, grezzi = documenti(a.fonti, spec)
    a.out.mkdir(parents=True, exist_ok=True)
    (a.out / "palazzo-chigi.json").write_text(json.dumps(riassunto, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf8")
    righe = ",\n".join(json.dumps(c, ensure_ascii=False, separators=(",", ":")) for c in dettaglio["capitoli"])
    testa = json.dumps({k: v for k, v in dettaglio.items() if k != "capitoli"}, ensure_ascii=False, separators=(",", ":"))
    (a.out / "palazzo-chigi-capitoli.json").write_text(f'{testa[:-1]},"capitoli":[\n{righe}\n]}}\n', encoding="utf8")
    if a.righe:
        a.righe.mkdir(parents=True, exist_ok=True)
        for nome, elenco in grezzi.items():
            with gzip.open(a.righe / f"{nome}.csv.gz", "wt", encoding="utf8", newline="") as f:
                csv.writer(f).writerows([["" if x is None else x for x in r] for r in elenco])
    print(json.dumps(riassunto["righe"]))


if __name__ == "__main__":
    main()
