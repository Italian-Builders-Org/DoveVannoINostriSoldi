"""Sisma 2016: contratti ANAC, confronto delle fasi 2025-2026 e altri canali di finanziamento.

Le righe arrivano da estratti compressi in tests/fixtures/sisma-2016/aperti, bloccati per byte e
SHA-256 nello spec. Regole che il modulo garantisce:
- un CIG vale una riga: più aggiudicazioni dello stesso CIG non moltiplicano l'importo;
- lotti di accordo quadro e contratti restano due insiemi separati, perché il primo è un tetto che
  il secondo consuma;
- un valore anomalo resta leggibile nella riga, con una nota, ed è fuori da somme e mediane.
"""
from __future__ import annotations

import csv
import gzip
import io
import re
from collections import Counter, defaultdict
from datetime import date
from decimal import Decimal
from pathlib import Path
from statistics import median
from typing import Any, Callable, Iterable

import integrated_curated_datasets as corpus

ROOT = Path(__file__).resolve().parents[2]
INIZIO_SISMA = "2016-08-24"
DATA_TAGLIO = "2026-12-01"  # ultimo aggiornamento ANAC negli estratti
SOGLIA_DOPPIONI = Decimal(40_000)
# Sopra la soglia europea dei lavori un affidamento diretto di servizi non è plausibile.
SOGLIA_UE_LAVORI = Decimal(5_538_000)

NOTA_DIRETTO = "Importo da verificare: affidamento diretto di servizi oltre la soglia europea"
NOTA_DOPPIO = "Possibile doppio CIG: stesso oggetto e stesso importo di "
NOTA_TRASFERITO = "Contratto passato a un nuovo CIG: "
NOTA_IMPORTI = "Più importi di aggiudicazione nella fonte: riportato il più recente"
NOTA_OLTRE_LOTTO = "Importo aggiudicato oltre l'importo del lotto"
NOTA_RIBASSO = "Ribasso fuori scala nella fonte"
NOTA_TERMINE = "Termine contrattuale errato nella fonte"
ESCLUDONO_DALLE_SOMME = (NOTA_DIRETTO, NOTA_DOPPIO, NOTA_TRASFERITO)

ACCORDO = "Accordo quadro"
DERIVATO = "Contratto derivato da accordo quadro"
SINGOLO = "Contratto singolo"
PICCOLO = "Piccolo affidamento (SmartCIG)"


class ApertiError(ValueError):
    pass


def numero_fase(testo: str) -> int | None:
    """FA_10 non è FA_1: il numero si legge per intero."""
    trovato = re.match(r"\s*FA_(\d+)\b", testo or "")
    return int(trovato.group(1)) if trovato else None


def macrofase(testo: str) -> str:
    numero = numero_fase(testo)
    if numero is None or numero > 10:
        raise ApertiError(f"fase non riconosciuta: {testo!r}")
    if numero == 0:
        return "non_avviati"
    if numero <= 6:
        return "pre_lavori"
    if numero == 7:
        return "in_corso"
    return "conclusi" if numero <= 9 else "rinunce"


def leggi(spec: dict, asset: str) -> list[dict[str, str]]:
    meta = spec["assets"][asset]
    raw = (ROOT / meta["path"]).read_bytes()
    if len(raw) != meta["bytes"] or corpus.sha256_bytes(raw) != meta["sha256"]:
        raise ApertiError(f"byte o hash divergenti per {meta['path']}")
    if meta["path"].endswith(".gz"):
        raw = gzip.decompress(raw)
    righe = list(csv.DictReader(io.StringIO(raw.decode("utf-8"))))
    for riga in righe:
        if "motivo" in riga:  # ANAC pubblica alcuni apostrofi come sequenza «u2019»
            riga["motivo"] = re.sub(r"U2019", "’", riga["motivo"], flags=re.I)
    if not righe:
        raise ApertiError(f"estratto vuoto: {meta['path']}")
    return righe


def euro(valore: str | Decimal | None) -> str | None:
    if valore in (None, ""):
        return None
    cifra = Decimal(str(valore))
    return str(int(cifra)) if cifra == cifra.to_integral_value() else format(cifra.quantize(Decimal("0.01")), "f")


def percento(valore: str | None) -> str | None:
    if not valore:
        return None
    return format(Decimal(valore).quantize(Decimal("0.001")).normalize(), "f")


def psv(intestazioni: list[str], righe: Iterable[list[Any]]) -> bytes:
    uscita = io.StringIO(newline="")
    scrittore = csv.writer(uscita, delimiter="|", lineterminator="\n")
    scrittore.writerow(intestazioni)
    for riga in righe:
        scrittore.writerow(["" if cella is None else str(cella) for cella in riga])
    return uscita.getvalue().encode("utf-8")


def per_cig(righe: Iterable[dict[str, str]]) -> dict[str, list[dict[str, str]]]:
    gruppi: dict[str, list[dict[str, str]]] = defaultdict(list)
    for riga in righe:
        gruppi[riga["cig"]].append(riga)
    return gruppi


def natura(riga: dict[str, str]) -> str:
    modalita, procedura = riga["modalita"].upper(), riga["procedura"].upper()
    if riga["archivio"] == "smartcig":
        return PICCOLO
    if "DISCENDENTE" in modalita or "ADESIONE" in procedura or riga["cig_accordo_quadro"]:
        return DERIVATO
    if modalita.startswith("ACCORDO QUADRO") or "ACCORDI QUADRO CON PIU" in riga["oggetto"].upper():
        return ACCORDO
    return SINGOLO


def aggiudicazione(righe: list[dict[str, str]]) -> tuple[dict[str, str] | None, bool]:
    """Una sola aggiudicazione per CIG, la più recente; il secondo valore segnala importi diversi."""
    con_importo = [r for r in righe if r["importo"]]
    if not con_importo:
        return (max(righe, key=lambda r: (r["data"], r["id_aggiudicazione"])) if righe else None), False
    scelta = max(con_importo, key=lambda r: (r["data"], r["id_aggiudicazione"], Decimal(r["importo"])))
    return scelta, len({Decimal(r["importo"]) for r in con_importo}) > 1


def ribasso_valido(valore: str | None) -> bool:
    return bool(valore) and Decimal(0) <= Decimal(valore) < Decimal(100)


def giorni(inizio: str, fine: str) -> int:
    return (date.fromisoformat(fine) - date.fromisoformat(inizio)).days


def ultima(righe: list[dict[str, str]], campo: str) -> str:
    return max((r[campo] for r in righe if r[campo]), default="")


def contratti(spec: dict) -> list[dict[str, Any]]:
    """Una riga per CIG con aggiudicazione, imprese, varianti, sospensioni, date e collaudo."""
    cup = defaultdict(list)
    for r in leggi(spec, "anacCupCig"):
        cup[r["cig"]].append(r["cup"])
    agg = per_cig(leggi(spec, "anacAggiudicazioni"))
    imprese = per_cig(leggi(spec, "anacAggiudicatari"))
    varianti = per_cig(leggi(spec, "anacVarianti"))
    sospensioni = per_cig(leggi(spec, "anacSospensioni"))
    subappalti = per_cig(leggi(spec, "anacSubappalti"))
    avvio = per_cig(leggi(spec, "anacAvvio"))
    fine = per_cig(leggi(spec, "anacFine"))
    collaudo = per_cig(leggi(spec, "anacCollaudo"))
    sal = per_cig(leggi(spec, "anacSal"))

    uscita: list[dict[str, Any]] = []
    for r in leggi(spec, "anacCig"):
        cig = r["cig"]
        note: list[str] = []
        scelta, discordi = aggiudicazione(agg.get(cig, []))
        importo = Decimal(scelta["importo"]) if scelta and scelta["importo"] else None
        lotto = Decimal(r["importo_lotto"]) if r["importo_lotto"] else None
        tipo = natura(r)
        if discordi:
            note.append(NOTA_IMPORTI)
        if (
            tipo == SINGOLO and r["procedura"] == "AFFIDAMENTO DIRETTO" and r["settore"] == "SERVIZI"
            and max(importo or 0, lotto or 0) > SOGLIA_UE_LAVORI
        ):
            note.append(NOTA_DIRETTO)
        if importo and lotto and importo > lotto * Decimal("1.05"):
            note.append(NOTA_OLTRE_LOTTO)
        ribasso = scelta["ribasso"] if scelta else ""
        if ribasso and not ribasso_valido(ribasso):
            note.append(NOTA_RIBASSO)
        termini = [a["termine_contrattuale"] for a in avvio.get(cig, []) if a["termine_contrattuale"]]
        termini_validi = [t for t in termini if t >= INIZIO_SISMA]
        if len(termini_validi) < len(termini):
            note.append(NOTA_TERMINE)
        termine = max(termini_validi, default="")
        ultimazione = ultima(fine.get(cig, []), "data_ultimazione")
        soste = sospensioni.get(cig, [])
        chiuse = [s for s in soste if s["data_ripresa"] and s["data_ripresa"] >= s["data_sospensione"]]
        nomi = {(i["codice_fiscale"], i["denominazione"]) for i in imprese.get(cig, []) if i["denominazione"]}
        ultimo_sal = max(sal.get(cig, []), key=lambda s: (int(s["progressivo"] or 0), s["data"]), default=None)
        chiusura = [m for f in fine.get(cig, []) for m in (f["motivo_risoluzione"], f["motivo_interruzione"]) if m]
        esiti = [c for c in collaudo.get(cig, [])]
        uscita.append({
            "cig": cig, "archivio": r["archivio"], "cup": sorted(cup.get(cig, [])), "data": r["data"],
            "oggetto": r["oggetto"], "settore": r["settore"], "procedura": r["procedura"], "natura": tipo,
            "stazione": r["stazione_appaltante"], "cfStazione": r["cf_stazione_appaltante"], "luogo": r["luogo_istat"],
            "lotto": lotto, "esito": r["esito"], "dataAggiudicazione": scelta["data"] if scelta else "",
            "importo": importo, "ribasso": ribasso, "offerte": scelta["offerte_ammesse"] if scelta else "",
            "imprese": sorted(nomi, key=lambda n: n[1]),
            "nonNominati": sum(1 for i in imprese.get(cig, []) if not i["denominazione"]),
            "varianti": len(varianti.get(cig, [])), "sospensioni": len(soste),
            "giorniSospensione": sum(giorni(s["data_sospensione"], s["data_ripresa"]) for s in chiuse) if chiuse else None,
            "senzaRipresa": sum(1 for s in soste if not s["data_ripresa"]),
            "subappalti": len(subappalti.get(cig, [])),
            "stipula": ultima(avvio.get(cig, []), "data_stipula"),
            "inizio": min((a["data_inizio"] for a in avvio.get(cig, []) if a["data_inizio"]), default=""),
            "termine": termine, "ultimazione": ultimazione,
            "oltreTermine": giorni(termine, ultimazione) if termine and ultimazione else None,
            "chiusura": "; ".join(dict.fromkeys(chiusura)),
            "collaudo": max((c["data_certificato"] or c["data_regolare_esecuzione"] for c in esiti), default=""),
            "esitoCollaudo": "; ".join(sorted({c["esito"] for c in esiti if c["esito"]})),
            "conCollaudo": bool(esiti),
            "salData": ultimo_sal["data"] if ultimo_sal else "", "salImporto": ultimo_sal["importo_sal"] if ultimo_sal else "",
            "salRitardo": "sì" if any(s["avanzamento"] == "IN RITARDO" for s in sal.get(cig, [])) else ("no" if ultimo_sal else ""),
            "pnrr": {"1": "sì", "0": "no"}.get(r["flag_pnrr_pnc"], ""), "note": note,
        })
    _segna_doppi(uscita)
    if len({c["cig"] for c in uscita}) != len(uscita):
        raise ApertiError("CIG ripetuto nell'elenco dei contratti")
    return uscita


def _segna_doppi(elenco: list[dict[str, Any]]) -> None:
    per_codice = {c["cig"]: c for c in elenco}
    uguali: dict[tuple[str, Decimal, str], list[dict[str, Any]]] = defaultdict(list)
    for c in elenco:
        trasferito = re.search(r"TRASF\w*\.?\s+(?:DA\s+)?CIG\s+(?:N\.?\s*)?([A-Z0-9]{10})\b", c["oggetto"].upper())
        if trasferito and trasferito.group(1) in per_codice and trasferito.group(1) != c["cig"]:
            per_codice[trasferito.group(1)]["note"].append(NOTA_TRASFERITO + c["cig"])
        if c["importo"] and c["importo"] >= SOGLIA_DOPPIONI and c["natura"] in (SINGOLO, DERIVATO):
            uguali[(re.sub(r"[^A-Z0-9]", "", c["oggetto"].upper()), c["importo"], c["cfStazione"])].append(c)
    for gruppo in uguali.values():
        primo, *altri = sorted(gruppo, key=lambda c: (c["data"], c["cig"]))
        for c in altri:
            c["note"].append(NOTA_DOPPIO + primo["cig"])


def nelle_somme(c: dict[str, Any]) -> bool:
    return bool(c["importo"]) and not any(n.startswith(ESCLUDONO_DALLE_SOMME) for n in c["note"])


URL_ANAC = "https://dati.anticorruzione.it/opendata"


def project_contratti(spec: dict) -> bytes:
    intestazioni = [
        "CIG", "CUP collegati", "Data", "Oggetto", "Settore", "Procedura", "Tipo di contratto", "Stazione appaltante",
        "CF stazione appaltante", "Codice ISTAT luogo", "Importo del lotto (euro)", "Esito", "Data aggiudicazione",
        "Importo aggiudicato (euro)", "Ribasso (%)", "Offerte ammesse", "Imprese affidatarie", "CF imprese affidatarie",
        "Affidatari senza nome", "Varianti", "Sospensioni", "Giorni di sospensione", "Sospensioni senza ripresa",
        "Subappalti autorizzati", "Data stipula", "Data inizio", "Termine contrattuale", "Data ultimazione",
        "Giorni oltre il termine", "Motivo chiusura anticipata", "Data collaudo", "Esito collaudo", "Data ultimo SAL",
        "Importo ultimo SAL (euro)", "SAL in ritardo", "PNRR o PNC", "Nota di controllo", "URL fonte",
    ]
    return psv(intestazioni, ([
        c["cig"], "; ".join(c["cup"]), c["data"], c["oggetto"], c["settore"], c["procedura"], c["natura"], c["stazione"],
        c["cfStazione"], c["luogo"], euro(c["lotto"]), c["esito"], c["dataAggiudicazione"], euro(c["importo"]),
        percento(c["ribasso"]), c["offerte"], "; ".join(n for _, n in c["imprese"]), "; ".join(cf for cf, _ in c["imprese"] if cf),
        c["nonNominati"], c["varianti"], c["sospensioni"], c["giorniSospensione"], c["senzaRipresa"], c["subappalti"],
        c["stipula"], c["inizio"], c["termine"], c["ultimazione"], c["oltreTermine"], c["chiusura"], c["collaudo"],
        c["esitoCollaudo"], c["salData"], euro(c["salImporto"]), c["salRitardo"], c["pnrr"], "; ".join(c["note"]), URL_ANAC,
    ] for c in contratti(spec)))


def _semplice(asset: str, intestazioni: list[str], riga: Callable[[dict[str, str]], list[Any]], url: str) -> Callable[[dict], bytes]:
    return lambda spec: psv([*intestazioni, "URL fonte"], ([*riga(r), url] for r in leggi(spec, asset)))


def project_sospensioni(spec: dict) -> bytes:
    def riga(r: dict[str, str]) -> list[Any]:
        coerente = r["data_ripresa"] and r["data_ripresa"] >= r["data_sospensione"]
        nota = "" if coerente or not r["data_ripresa"] else "Ripresa precedente alla sospensione nella fonte"
        return [r["cig"], r["data_sospensione"], r["data_ripresa"], giorni(r["data_sospensione"], r["data_ripresa"]) if coerente else None, r["motivo"], nota, URL_ANAC]
    return psv(["CIG", "Data sospensione", "Data ripresa", "Giorni", "Motivo", "Nota di controllo", "URL fonte"], (riga(r) for r in leggi(spec, "anacSospensioni")))


FONTI_CONTRATTO = [
    ("entrate_con_dest_vincolata_pubblica_nazionale_centrale", "Fondi statali vincolati (euro)"),
    ("entrate_con_dest_vincolata_pubblica_nazionale_regionale", "Fondi regionali vincolati (euro)"),
    ("entrate_con_dest_vincolata_pubblica_nazionale_locale", "Fondi locali vincolati (euro)"),
    ("entrate_con_dest_vincolata_pubblica_nazionale_altri", "Altri fondi pubblici vincolati (euro)"),
    ("entrate_con_dest_vincolata_pubblica_comunitaria", "Fondi europei vincolati (euro)"),
    ("fondi_di_bilancio_della_stazione_appaltante", "Bilancio della stazione appaltante (euro)"),
    ("fondi_di_bilancio_dellamministrazione_competente", "Bilancio dell'amministrazione competente (euro)"),
    ("entrate_con_dest_vincolata_privati", "Fondi privati vincolati (euro)"),
    ("apporto_di_capitali_privati", "Capitali privati (euro)"),
    ("mutuo", "Mutuo (euro)"),
    ("sfruttamento_economico_e_funzionale_del_bene", "Sfruttamento economico del bene (euro)"),
    ("trasferimento_immobili_art53", "Trasferimento di immobili (euro)"),
    ("altro", "Altro (euro)"),
]


def chiave_opera(identificativo: str) -> str:
    return re.sub(r"_0*", "_", identificativo.strip().upper())


def confronto_opere(spec: dict) -> list[dict[str, Any]]:
    """Fase al 30/04/2026 contro 30/04/2025, solo per identificativi presenti una volta in entrambe."""
    nuove, vecchie = leggi(spec, "pubblicaOpere"), leggi(spec, "riscontroActionAid")
    conta_nuove = Counter(chiave_opera(r["eues_id_norm"] or r["eues_id"]) for r in nuove)
    conta_vecchie = Counter(chiave_opera(r["eues_id"]) for r in vecchie)
    indice = {chiave_opera(r["eues_id"]): r for r in vecchie}
    cig = defaultdict(set)
    for r in leggi(spec, "anacCupCig"):
        cig[r["cup"]].add(r["cig"])
    lavori = {r["cig"] for r in leggi(spec, "anacCig") if r["settore"] == "LAVORI"}
    uscita = []
    for r in nuove:
        chiave = chiave_opera(r["eues_id_norm"] or r["eues_id"])
        ora = numero_fase(r["fase_di_avanzamento_al_30_aprile_2026"])
        prima = indice.get(chiave)
        fase_prima = numero_fase(prima["fase_di_avanzamento_al_30_aprile_2025"]) if prima else None
        if prima is None:
            esito = "Non presente nel 2025"
        elif not re.search(r"\d", chiave) or conta_nuove[chiave] > 1 or conta_vecchie[chiave] > 1 or fase_prima is None:
            esito = "Non confrontabile"
        elif ora == 10:
            esito = "Rinuncia o revoca"
        elif ora == fase_prima:
            esito = "Conclusa in entrambe le date" if ora in (8, 9) else "Stessa fase"
        else:
            esito = "Fase successiva" if ora > fase_prima else "Fase precedente"
        cup = r["cupxall"].strip()
        collegati = cig.get(cup, set()) if cup else set()
        uscita.append({
            "id": r["eues_id_norm"] or r["eues_id"], "cup": cup, "comune": r["comune"].strip(), "provincia": r["prov"].strip(),
            "regione": r["regione"].strip().upper(), "istat": r["cod_istat_comune"], "nome": re.sub(r"\s+", " ", r["denominazione_interventoxall"]).strip().replace("|", "/"),
            "attuatore": r["soggetto_attuatore"].strip(), "importo": Decimal(r["importo_programmato_esclusi_oc_126"] or 0),
            "fase2025": prima["fase_di_avanzamento_al_30_aprile_2025"].strip() if prima else "",
            "fase2026": r["fase_di_avanzamento_al_30_aprile_2026"].strip(), "esito": esito,
            "cig": len(collegati), "cigLavori": len(collegati & lavori),
        })
    return uscita


def project_avanzamento(spec: dict, url: str) -> bytes:
    return psv([
        "ID intervento", "CUP", "Comune", "Provincia", "Regione", "Codice ISTAT comune", "Denominazione intervento",
        "Soggetto attuatore", "Importo programmato (euro)", "Fase al 30/04/2025", "Fase al 30/04/2026", "Confronto",
        "CIG collegati", "CIG di lavori collegati", "URL fonte",
    ], ([o["id"], o["cup"], o["comune"], o["provincia"], o["regione"], o["istat"], o["nome"], o["attuatore"], euro(o["importo"]),
         o["fase2025"], o["fase2026"], o["esito"], o["cig"], o["cigLavori"], url] for o in confronto_opere(spec)))


FONTI_METADATI = {
    "anac": {"holder": "ANAC, Banca dati nazionale dei contratti pubblici", "referencePeriod": "CIG 2016-2026 collegati ai CUP delle opere; aggiornamento ANAC del 3 dicembre 2026"},
    "foiaGithub": {"holder": "Commissario straordinario sisma 2016; riscontro 2025 di ActionAid e OnData", "referencePeriod": "Fasi al 30 aprile 2025 e al 30 aprile 2026"},
    "opencoesione": {"holder": "OpenCoesione, Dipartimento per le politiche di coesione", "referencePeriod": "Progetti avviati dal 24 agosto 2016; dati al 31 agosto 2026"},
    "nextappennino": {"holder": "Commissario straordinario sisma 2016, ordinanze del Fondo complementare", "referencePeriod": "Graduatorie 2023-2024"},
    "rna": {"holder": "Registro nazionale degli aiuti di Stato, Ministero delle Imprese", "referencePeriod": "Concessioni da luglio 2017 a dicembre 2026"},
    "protezioneCivile": {"holder": "Dipartimento della Protezione Civile", "referencePeriod": "Trasferimenti 2017-2024; file aggiornato al 23 giugno 2026"},
    "corteLazio": {"holder": "Corte dei conti, Sezione di controllo per il Lazio", "referencePeriod": "Spesa 2016-2019, delibera 129/2020/GEST"},
}


def definizioni(spec: dict) -> list[dict[str, Any]]:
    urls = spec["sourceUrls"]
    foia = urls["foiaGithub"]

    def voce(codice: str, titolo: str, dominio: str, avvertenze: list[str], progetto: Callable[[dict], bytes], *, fonte: str = "anac", campi: list[str] | None = None, autorita: str = "official-primary", licenza: str = "not-declared") -> dict[str, Any]:
        return {
            "id": f"sisma-2016-{codice}", "title": f"Sisma 2016 · {titolo}", "domain": dominio, "relativePath": f"sisma-2016-{codice}.psv",
            "authority": autorita, "licenseStatus": licenza, "caveats": avvertenze, "sourceFields": campi or ["URL fonte"], "project": progetto,
            "metadata": {**FONTI_METADATI[fonte], "canonicalUrls": [urls[fonte]]},
        }

    nomi = "Persone fisiche, ditte individuali e studi professionali sono conteggiati senza nome né codice fiscale."
    parziale = "Gli eventi compaiono solo se la stazione appaltante li ha comunicati ad ANAC: un campo vuoto non dimostra che l'evento non ci sia stato."
    return [
        voce("contratti", "contratti ANAC, una riga per CIG (2016-2026)", "procurement", [
            "Una riga per CIG. L'importo aggiudicato è uno solo per CIG, anche con più aggiudicazioni; gli accordi quadro sono tetti e non vanno sommati ai contratti che ne derivano.",
            "Per i CIG con «Nota di controllo» il valore è quello della fonte: importi non plausibili, doppi CIG e contratti trasferiti vanno esclusi dalle somme.",
            parziale, nomi,
            "I CIG sono quelli legati ai CUP delle opere: un CUP può coprire anche spese estranee al sisma. Per 609 CIG collegati ANAC non pubblica la scheda.",
        ], project_contratti),
        voce("varianti", "varianti ai contratti", "procurement", [parziale, "Il motivo è la voce scelta dalla stazione appaltante; l'importo della variante non è pubblicato in questa tabella."],
             _semplice("anacVarianti", ["CIG", "ID variante", "Data approvazione", "Motivo", "Data atto aggiuntivo"], lambda r: [r["cig"], r["id_variante"], r["data_approvazione"], r["motivo"], r["data_atto_aggiuntivo"]], urls["anac"])),
        voce("sospensioni", "sospensioni dei lavori e dei servizi", "procurement", [parziale, "Senza data di ripresa la sospensione può essere ancora aperta oppure la ripresa può non essere stata comunicata."], project_sospensioni),
        voce("stati-avanzamento", "stati di avanzamento dei lavori (SAL)", "procurement", [parziale, "L'importo del SAL è di norma progressivo: i SAL dello stesso CIG non si sommano."],
             _semplice("anacSal", ["CIG", "Numero SAL", "Data SAL", "Importo SAL (euro)", "Avanzamento dichiarato", "Giorni di scostamento", "Data certificato di pagamento", "Importo certificato (euro)"],
                       lambda r: [r["cig"], r["progressivo"], r["data"], euro(r["importo_sal"]), r["avanzamento"], r["giorni_scostamento"], r["data_certificato"], euro(r["importo_certificato"])], urls["anac"])),
        voce("subappalti", "subappalti autorizzati", "procurement", [parziale, nomi, "La fonte riporta una classe di importo, non l'importo del subappalto."],
             _semplice("anacSubappalti", ["CIG", "ID subappalto", "Data autorizzazione", "Oggetto", "Categoria", "Classe di importo", "Tipo di subappaltatore", "Subappaltatore", "CF subappaltatore"],
                       lambda r: [r["cig"], r["id_subappalto"], r["data_autorizzazione"], r["oggetto"], r["categoria"], r["classe_importo"], r["tipo"], r["denominazione"], r["codice_fiscale"]], urls["anac"])),
        voce("fonti-contratti", "fonti di finanziamento dichiarate nei contratti", "procurement", [
            "Importi scritti dalle stazioni appaltanti: alcune righe superano il valore dell'intero programma. La tabella serve a leggere il singolo CIG e non per fare totali.", parziale],
             _semplice("anacFonti", ["CIG", *[n for _, n in FONTI_CONTRATTO]], lambda r: [r["cig"], *[euro(r[k]) for k, _ in FONTI_CONTRATTO]], urls["anac"])),
        voce("avanzamento-opere", "fase delle opere pubbliche, 2025 e 2026 a confronto", "public-spending", [
            "Confronta la fase al 30/04/2025 (tabella ActionAid) con quella al 30/04/2026 (consegna FOIA) per gli identificativi presenti una sola volta in entrambe.",
            "«Stessa fase» indica che la voce non è cambiata tra le due date: dentro una fase possono esserci attività in corso.",
            "Il numero di CIG dipende dal CUP: senza CUP il collegamento non è possibile.",
        ], lambda s: project_avanzamento(s, foia), fonte="foiaGithub", autorita="mixed-official-records"),
        voce("opencoesione", "progetti OpenCoesione nei Comuni del sisma", "cohesion", [
            "Progetti avviati dal 24 agosto 2016, o senza data di inizio, che OpenCoesione segnala per il tema sisma o che lo citano. La selezione può comprendere progetti legati ad altri terremoti, come L'Aquila 2009.",
            "Finanziamento, impegni e pagamenti sono tre fasi dello stesso progetto e non si sommano. Una parte può essere già compresa nelle opere del Commissario.",
            "I titoli e i nomi che possono indicare una persona non sono riportati.",
        ], _semplice("opencoesione", ["Codice locale", "CUP", "Titolo", "Ciclo", "Tema", "Fonte", "Programma", "Natura", "Regione", "Provincia", "Comune", "Finanziamento pubblico (euro)", "Costo coesione (euro)", "Impegni (euro)", "Pagamenti (euro)", "Data inizio", "Fine prevista", "Fine effettiva", "Stato", "Programmatore", "Attuatore", "Data aggiornamento", "URL progetto"],
                     lambda r: [r["codice_locale"], r["cup"], r["titolo"], r["ciclo"], r["tema"], r["fonte"], r["programma"], r["natura"], r["regione"], r["provincia"], r["comune"], *[euro(r[k]) for k in ("finanziamento_pubblico", "costo_coesione", "impegni", "pagamenti")], r["inizio"], r["fine_prevista"], r["fine_effettiva"], r["stato"], r["programmatore"], r["attuatore"], r["aggiornamento"], r["url"]], urls["opencoesione"]), fonte="opencoesione", campi=["URL fonte", "URL progetto"]),
        voce("nextappennino", "NextAppennino, domande nelle graduatorie", "public-spending", [
            "Una riga per voce di graduatoria, senza il nome del richiedente. La stessa domanda può comparire in due allegati: la colonna «Domanda ripetuta» lo segnala.",
            "Le graduatorie delle ordinanze 45, 46, 55, 56 e 58 sono immagini e mancano. Contributo richiesto, concedibile ed erogato sono valori diversi.",
            "Il perimetro comprende anche il cratere del 2009.",
        ], _semplice("nextappennino", ["Riga", "Misura", "Ordinanza", "Allegato", "Regione", "Cratere", "Investimento richiesto (euro)", "Contributo richiesto (euro)", "Investimento ammesso (euro)", "Contributo concedibile (euro)", "Esito", "Domanda ripetuta", "URL graduatoria"],
                     lambda r: [r["riga"], r["misura"], r["ordinanza"], r["allegato"], r["regione"], r["ambito"], *[euro(r[k]) for k in ("investimento_richiesto", "contributo_richiesto", "investimento_ammesso", "contributo_concedibile")], r["esito"], r["protocollo_ripetuto"], r["url"]], urls["nextappennino"]), fonte="nextappennino", campi=["URL fonte", "URL graduatoria"]),
        voce("aiuti-imprese", "aiuti alle imprese nel Registro nazionale", "public-spending", [
            "Totali per misura, anno di concessione e regione: i singoli beneficiari non sono riportati.",
            "L'elemento di aiuto è il vantaggio stimato, l'importo nominale è il valore della misura: non si sommano. Alcune misure coincidono con contributi già presenti nella ricostruzione privata.",
            "Alcune misure coprono anche il cratere 2009 o altre aree del Mezzogiorno.",
        ], _semplice("rnaMisure", ["Misura", "Anno", "Regione", "Tipo di misura", "Aiuti concessi", "Elemento di aiuto (euro)", "Importo nominale (euro)"],
                     lambda r: [r["misura"], r["anno"], r["regione"], r["tipo_misura"], r["aiuti"], euro(r["elemento_aiuto"]), euro(r["importo_nominale"])], urls["rna"]), fonte="rna"),
        voce("protezione-civile", "trasferimenti della Protezione Civile (2017-2024)", "public-spending", [
            "Somme trasferite agli enti per l'emergenza: non sono la spesa finale e possono comprendere risorse del Fondo di solidarietà europeo.",
            "Il nome del beneficiario è quello della fonte e lo stesso ente può comparire con grafie diverse.",
        ], _semplice("protezioneCivile", ["Stato di emergenza", "Beneficiario", "Atto", "Importo trasferito (euro)", "Data"], lambda r: [r["stato_emergenza"], r["beneficiario"], r["normativa"], euro(r["importo"]), r["data_invio"]], urls["protezioneCivile"]), fonte="protezioneCivile"),
        voce("emergenza-lazio", "spesa per l'emergenza nel Lazio (2016-2019)", "public-spending", [
            "Solo Lazio, dalla delibera 129/2020 della Corte dei conti. Le righe di subtotale e totale sono segnalate in nota e non si sommano alle altre.",
            "Il totale della tabella (253.458.785,62 euro) comprende due volte il subtotale di 10.396.874,14 euro: la somma delle voci è 243.061.911,48 euro.",
        ], _semplice("emergenzaLazio", ["Voce", "Spesa 2016 (euro)", "Spesa 2017 (euro)", "Spesa 2018 (euro)", "Spesa 2019 (euro)", "Totale (euro)", "Nota"],
                     lambda r: [r["voce"], *[euro(r[f"spesa_{a}"]) for a in range(2016, 2020)], euro(r["totale"]), r["nota"]], urls["corteLazio"]), fonte="corteLazio"),
    ]


def centesimi(valore: Decimal) -> int:
    return int((valore * 100).to_integral_value())


def classifica(voci: Iterable[str], quante: int) -> list[dict[str, Any]]:
    conta = Counter(voci)
    return [{"nome": nome, "numero": numero} for nome, numero in sorted(conta.items(), key=lambda x: (-x[1], x[0]))[:quante]]


def ente_trasferimento(nome: str) -> str:
    alto = nome.upper()
    for regione in ("MARCHE", "UMBRIA", "LAZIO", "ABRUZZO"):
        if regione in alto and "REGION" in alto and "MIB" not in alto and "SEGRET" not in alto:
            return f"Regione {regione.title()}"
    if re.search(r"VIGILI|INTERNO|POLIZIA|DIFESA|CARABINIERI|ESERCITO|FINANZA|PREFET", alto):
        return "Forze dello Stato e prefetture"
    if "MIB" in alto:
        return "Beni culturali"
    return "Altri enti"


def imprese_affidatarie(contratti_validi: list[dict]) -> dict[str, Any]:
    """Importi per impresa solo dove l'affidataria è una: ANAC non divide l'importo dei raggruppamenti."""
    gruppi: dict[str, dict[str, Any]] = {}
    quote = {"una": [0, Decimal(0)], "gruppo": [0, Decimal(0)], "altri": [0, Decimal(0)]}
    for c in contratti_validi:
        codici = {cf or nome for cf, nome in c["imprese"]}
        tipo = "altri" if c["nonNominati"] or not codici else "una" if len(codici) == 1 else "gruppo"
        quote[tipo][0] += 1
        quote[tipo][1] += c["importo"]
        if tipo == "una":
            voce = gruppi.setdefault(next(iter(codici)), {"nomi": Counter(), "contratti": 0, "importo": Decimal(0)})
            voce["nomi"][c["imprese"][0][1]] += 1
            voce["contratti"] += 1
            voce["importo"] += c["importo"]
    prime = sorted(gruppi.values(), key=lambda v: (-v["importo"], v["nomi"].most_common(1)[0][0]))[:10]
    return {
        **{tipo: {"contratti": n, "importoCents": centesimi(importo)} for tipo, (n, importo) in quote.items()},
        "prime": [{"nome": v["nomi"].most_common(1)[0][0], "contratti": v["contratti"], "importoCents": centesimi(v["importo"])} for v in prime],
    }


def studio(spec: dict) -> dict[str, Any]:
    """Numeri della pagina: ogni importo resta nel proprio stato contabile."""
    elenco = contratti(spec)
    con_importo = [c for c in elenco if nelle_somme(c)]
    singoli = [c for c in con_importo if c["natura"] in (SINGOLO, DERIVATO)]
    quadro = [c for c in con_importo if c["natura"] == ACCORDO]
    esclusi = [c for c in elenco if c["importo"] and not nelle_somme(c)]
    lavori = [c for c in elenco if c["settore"] == "LAVORI" and c["archivio"] == "cig"]
    ribassi = [Decimal(c["ribasso"]) for c in lavori if ribasso_valido(c["ribasso"]) and Decimal(c["ribasso"]) > 0]
    scaduti = [c for c in lavori if c["termine"] and c["termine"] < DATA_TAGLIO]
    con_fine = [c for c in lavori if c["oltreTermine"] is not None]
    senza_fine = [c for c in scaduti if not c["ultimazione"] and not c["conCollaudo"] and not c["chiusura"]]

    stazioni: dict[str, dict[str, Any]] = {}
    for c in singoli:
        voce = stazioni.setdefault(c["cfStazione"] or c["stazione"], {"nomi": Counter(), "contratti": 0, "importo": Decimal(0)})
        voce["nomi"][c["stazione"]] += 1
        voce["contratti"] += 1
        voce["importo"] += c["importo"]
    per_settore = []
    for settore in ("LAVORI", "SERVIZI", "FORNITURE"):
        gruppo = [c for c in singoli if c["settore"] == settore]
        per_settore.append({"nome": settore.title(), "contratti": len(gruppo), "importoCents": centesimi(sum((c["importo"] for c in gruppo), Decimal(0)))})

    opere = confronto_opere(spec)
    confronto = []
    for esito in ("Fase successiva", "Stessa fase", "Conclusa in entrambe le date", "Fase precedente", "Rinuncia o revoca", "Non presente nel 2025", "Non confrontabile"):
        gruppo = [o for o in opere if o["esito"] == esito]
        confronto.append({"nome": esito, "opere": len(gruppo), "importoCents": centesimi(sum((o["importo"] for o in gruppo), Decimal(0)))})
    if sum(v["opere"] for v in confronto) != len(opere):
        raise ApertiError("confronto delle fasi incompleto")
    ferme = [o for o in opere if o["esito"] == "Stessa fase"]
    per_fase = []
    for numero in range(0, 8):
        gruppo = [o for o in ferme if numero_fase(o["fase2026"]) == numero]
        per_fase.append({"nome": re.sub(r"^FA_\d+\s*-\s*", "", gruppo[0]["fase2026"]), "opere": len(gruppo), "importoCents": centesimi(sum((o["importo"] for o in gruppo), Decimal(0)))})

    oc = leggi(spec, "opencoesione")
    somma = lambda righe, campo: centesimi(sum((Decimal(r[campo]) for r in righe if r[campo]), Decimal(0)))
    na = leggi(spec, "nextappennino")
    rna = defaultdict(lambda: [0, Decimal(0)])
    for r in leggi(spec, "rnaMisure"):
        rna[r["misura"]][0] += int(r["aiuti"])
        rna[r["misura"]][1] += Decimal(r["elemento_aiuto"] or 0)
    pc_gruppi = defaultdict(lambda: [0, Decimal(0)])
    for r in leggi(spec, "protezioneCivile"):
        voce = pc_gruppi[ente_trasferimento(r["beneficiario"])]
        voce[0] += 1
        voce[1] += Decimal(r["importo"])
    lazio = [r for r in leggi(spec, "emergenzaLazio") if not r["nota"]]
    # Il totale stampato nella tabella comprende anche il subtotale, quindi conta due volte due voci.
    segnate = {r["nota"].split()[0]: Decimal(r["totale"]) for r in leggi(spec, "emergenzaLazio") if r["nota"]}
    somma_lazio = sum((Decimal(r["totale"]) for r in lazio), Decimal(0))
    if somma_lazio + segnate["subtotale"] != segnate["totale"]:
        raise ApertiError("le voci del Lazio non tornano con la tabella della Corte dei conti")

    chiusure = [m for c in elenco if c["chiusura"] for m in c["chiusura"].split("; ")]
    return {
        "contratti": {
            "cig": len(elenco), "piccoli": sum(c["archivio"] == "smartcig" for c in elenco),
            "singoli": {"numero": len(singoli), "importoCents": centesimi(sum((c["importo"] for c in singoli), Decimal(0)))},
            "accordiQuadro": {"numero": len(quadro), "importoCents": centesimi(sum((c["importo"] for c in quadro), Decimal(0)))},
            "esclusi": len(esclusi), "senzaImporto": sum(1 for c in elenco if c["archivio"] == "cig" and not c["importo"]),
            "perSettore": per_settore,
            "ribassi": {"numero": len(ribassi), "mediana": float(round(median(ribassi), 1))},
            "varianti": {"cig": sum(c["varianti"] > 0 for c in elenco), "numero": sum(c["varianti"] for c in elenco), "motivi": classifica((r["motivo"] for r in leggi(spec, "anacVarianti") if r["motivo"]), 4)},
            "sospensioni": {"cig": sum(c["sospensioni"] > 0 for c in elenco), "numero": sum(c["sospensioni"] for c in elenco), "senzaRipresa": sum(c["senzaRipresa"] > 0 for c in elenco), "motivi": classifica((r["motivo"] for r in leggi(spec, "anacSospensioni") if r["motivo"]), 4)},
            "subappalti": {"cig": sum(c["subappalti"] > 0 for c in elenco), "numero": sum(c["subappalti"] for c in elenco)},
            "collaudi": sum(c["conCollaudo"] for c in elenco), "chiusureAnticipate": {"cig": sum(bool(c["chiusura"]) for c in elenco), "motivi": classifica(chiusure, 3)},
            "termini": {
                "lavori": len(lavori), "conTermine": sum(bool(c["termine"]) for c in lavori), "scaduti": len(scaduti), "senzaFine": len(senza_fine),
                "conFine": len(con_fine), "oltre": sum(c["oltreTermine"] > 0 for c in con_fine), "medianaGiorni": round(median(c["oltreTermine"] for c in con_fine if c["oltreTermine"] > 0)),
            },
        },
        "imprese": imprese_affidatarie([c for c in elenco if nelle_somme(c) and c["natura"] in (SINGOLO, DERIVATO)]),
        "stazioni": [
            {"nome": v["nomi"].most_common(1)[0][0], "contratti": v["contratti"], "importoCents": centesimi(v["importo"])}
            for v in sorted(stazioni.values(), key=lambda v: (-v["importo"], v["nomi"].most_common(1)[0][0]))[:10]
        ],
        "avanzamento": {
            "confronto": confronto, "stessaFase": per_fase,
            "maggiori": [
                {"nome": o["nome"], "comune": o["comune"], "provincia": o["provincia"], "fase": re.sub(r"^FA_\d+\s*-\s*", "", o["fase2026"]), "importoCents": centesimi(o["importo"])}
                for o in sorted((o for o in ferme if numero_fase(o["fase2026"]) <= 6), key=lambda o: (-o["importo"], o["id"]))[:10]
            ],
        },
        "tracciabilita": {
            "opere": len(opere), "senzaCup": sum(not o["cup"] for o in opere), "conCupSenzaCig": sum(bool(o["cup"]) and not o["cig"] for o in opere),
            "conCig": sum(o["cig"] > 0 for o in opere), "comuni": len({o["istat"] for o in opere if o["istat"]}),
        },
        "altriCanali": {
            "protezioneCivile": {
                "trasferimenti": sum(v[0] for v in pc_gruppi.values()), "importoCents": centesimi(sum((v[1] for v in pc_gruppi.values()), Decimal(0))),
                "enti": [{"nome": nome, "numero": v[0], "importoCents": centesimi(v[1])} for nome, v in sorted(pc_gruppi.items(), key=lambda x: -x[1][1])],
            },
            "emergenzaLazio": {"vociCents": centesimi(somma_lazio), "totaleStampatoCents": centesimi(segnate["totale"]), "contatoDueVolteCents": centesimi(segnate["subtotale"])},
            "openCoesione": {"progetti": len(oc), "finanziatoCents": somma(oc, "finanziamento_pubblico"), "impegniCents": somma(oc, "impegni"), "pagamentiCents": somma(oc, "pagamenti")},
            "nextAppennino": {"voci": len(na), "esiti": classifica((r["esito"] for r in na), 10)},
            "aiutiImprese": [{"nome": nome, "numero": v[0], "importoCents": centesimi(v[1])} for nome, v in sorted(rna.items(), key=lambda x: -x[1][1])[:6]],
        },
    }
