#!/usr/bin/env python3
"""
Helper per ispezione mirata e verificabile (con numero pagina PDF esatto)
dei bilanci d'esercizio e delle Note Integrative convertiti con pdftotext -layout.
"""
import sys
import re
from pathlib import Path

TXT_DIR = Path(__file__).resolve().parent.parent / "raw/pdf_txt"

def dump_company(name: str, extra_pages=None):
    pages = (TXT_DIR / f"{name}.txt").read_text(encoding="utf-8", errors="ignore").split("\x0c")
    print(f"\n{'#'*70}\nCOMPANY: {name} | TOTAL PAGES: {len(pages)}\n{'#'*70}")

    # 1. Print exact SP & CE lines from pages that contain both key headers
    def show_matching_lines(label, regex, max_hits=18, ctx=1):
        print(f"\n--- [{label}] ---")
        shown = 0
        for pno, p in enumerate(pages, 1):
            lines = p.splitlines()
            for i, l in enumerate(lines):
                if re.search(regex, l, re.I):
                    lo = max(0, i - ctx)
                    hi = min(len(lines), i + ctx + 1)
                    block = " | ".join(x.strip() for x in lines[lo:hi] if x.strip())
                    if block:
                        print(f"  [p.{pno}] {block[:210]}")
                        shown += 1
                        if shown >= max_hits:
                            return

    show_matching_lines("ID/SOCIO", r"codice fiscale|partita iva|p\.?\s*iva|capitale sociale|socio unico|compagine sociale|detenut[oa] al|quota.*%", max_hits=10, ctx=0)
    show_matching_lines("CE_RICAVI_UTILE", r"totale valore della produzione|valore della produzione\s+[\d\.]|totale ricavi|ricavi delle vendite|utile\s*\(perdita\)\s*dell.?esercizio|risultato\s*(netto)?\s*dell.?esercizio|perdita dell.?esercizio", max_hits=14, ctx=0)
    show_matching_lines("SP_PN_DEBITI_FONDI", r"totale patrimonio netto|patrimonio netto\s+[\d\.]|totale debiti|totale fondi per rischi|b\)\s*fondi per rischi|fondi per rischi e oneri\s+[\d\.]", max_hits=14, ctx=0)
    show_matching_lines("CREDITI_CONTROLLANTI_SVAL", r"verso controllanti|verso soci|crediti verso.*comune|crediti verso.*roma capitale|crediti verso.*regione|fondo svalutazione crediti|svalutazione.*crediti", max_hits=16, ctx=0)
    show_matching_lines("CONTRATTO_SERVIZIO_CONTRIB", r"contratto di servizio|corrispettivi.*servizio|contributi in conto esercizio|contributi.*regione|corrispettivo.*contratto", max_hits=12, ctx=0)
    show_matching_lines("RICAPITALIZZAZIONI", r"versament.*conto capitale|copertura perdite|ripiano.*perdite|aumento.*capitale|ricapitalizz", max_hits=10, ctx=0)
    show_matching_lines("GARANZIE_IMPEGNI", r"fideiussion|garanzie.*prestate|impegni.*non risultanti|conti d.ordine", max_hits=8, ctx=0)
    show_matching_lines("COMPENSI_CONSULENZE", r"compensi.*amministratori|compensi.*collegio sindacale|organo amministrativo|consulenze.*euro|spese per consulenze|costi per consulenze", max_hits=10, ctx=1)
    show_matching_lines("DIPENDENTI", r"numero medio.*dipendenti|organico medio|totale.*dipendenti|media.*dipendenti|forza lavoro", max_hits=8, ctx=1)
    show_matching_lines("REVISORI_CRITICITA", r"continuità aziendale|richiamo di informativa|giudizio con rilievi|incertezza significativa|concordato|piano di risanamento|in house", max_hits=10, ctx=0)

if __name__ == "__main__":
    for arg in sys.argv[1:]:
        dump_company(arg)
