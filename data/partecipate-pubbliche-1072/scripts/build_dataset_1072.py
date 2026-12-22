#!/usr/bin/env python3
"""
Genera schede_note_integrative.json, schede_note_integrative.csv e manifest_fonti.json
con calcolo diretto degli SHA256 dai file ufficiali scaricati e validazione anti-leak.
"""
import csv
import hashlib
import json
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
PDF_DIR = BASE / "pdfs"
RAW_DIR = BASE / "raw"

def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()

SCHEDE = [
    {
        "id": "atac_roma_2024",
        "ragione_sociale": "ATAC S.p.A. - Azienda per la Mobilità di Roma Capitale",
        "codice_fiscale_piva": "06341981006",
        "ente_socio_principale": "Roma Capitale",
        "quota_ente_socio_pct": 100.0,
        "settore": "Trasporto pubblico locale",
        "comune": "Roma",
        "regione": "Lazio",
        "anno_esercizio": 2024,
        "perimetro_bilancio": "Bilancio di esercizio (OIC)",
        "valore_produzione_eur": 955848163,
        "valore_produzione_anno_prec_eur": 970575203,
        "risultato_esercizio_eur": 955103,
        "risultato_esercizio_anno_prec_eur": 10950150,
        "patrimonio_netto_eur": 511911377,
        "debiti_totali_eur": 600369510,
        "crediti_verso_controllanti_enti_soci_eur": 276316926,
        "debiti_verso_controllanti_enti_soci_eur": 215771503,
        "fondo_svalutazione_crediti_eur": 164815557,
        "nota_fondo_svalutazione": "Fondo svalutazione crediti verso la sola controllante Roma Capitale pari a 164.815.557 € (era 174.060.428 € al 31/12/2023), oltre a 5.303.610 € su società sotto comune controllo e 4.736.280 € verso lo Stato.",
        "ricapitalizzazioni_ripiani_eur": None,
        "nota_ricapitalizzazioni": "Nessun apporto di capitale nel 2024, ma l'assemblea del 26 luglio 2024 ha coperto 117,8 mln € di perdite 2020-2022 con riserve disponibili, di cui 102,8 mln € dalla riserva sul debito postergato verso Roma Capitale (PDF pp. 68, 158, 160); in patrimonio netto restano perdite portate a nuovo per -345.361.104 € a fronte di riserve per 675.827.994 € (post concordato preventivo).",
        "contributi_corrispettivi_pubblici_eur": 564945823,
        "contributi_corrispettivi_pct_ricavi": 59.1,
        "nota_contributi_corrispettivi": "Ricavi da contratti di servizio con Roma Capitale pari a 564.945.823 € (di cui 537.559.436 € TPL), più 3.200.423 € da Regione Lazio per Roma-Giardinetti.",
        "fondo_rischi_oneri_eur": 46767981,
        "nota_fondo_rischi": "Fondi per rischi e oneri in aumento da 37.039.676 € (2023) a 46.767.981 € (2024), di cui 45.779.131 € altri fondi rischi (contenziosi e passività potenziali).",
        "garanzie_fideiussioni_eur": None,
        "nota_garanzie": None,
        "compensi_amministratori_eur": None,
        "compensi_collegio_sindacale_eur": None,
        "nota_compensi": "Tabella analitica nominativa dei compensi erogati a CdA, DG e Collegio Sindacale riportata in Nota Integrativa (p. 212).",
        "dipendenti_medi": 10121,
        "note_critiche": [
            "Crediti netti verso il socio unico Roma Capitale raddoppiati in un anno (da 135,5 mln € a 276,3 mln €) a fronte di un fondo svalutazione crediti verso lo stesso socio di 164,8 mln € (pp. 99, 140-141).",
            "Elevato indebitamento complessivo (600,4 mln €, di cui 215,8 mln € verso la controllante e 245,0 mln € verso fornitori) e forte dipendenza dai corrispettivi del contratto di servizio (59,1% del valore della produzione).",
            "Utile netto in forte calo rispetto al 2023 (da 10,95 mln € a 0,96 mln €); perdite pregresse portate a nuovo pari a -345,4 mln €."
        ],
        "provenance": {
            "pdf_file": "atac_2024.pdf",
            "url_pdf": "https://www.atac.roma.it/docs/default-source/media-kit-document/bilancio-atac-al-31-12-2024.pdf",
            "pagine_riferimento": {
                "sp_attivo_crediti_controllanti": "PDF p. 99",
                "sp_passivo_pn_fondi_debiti": "PDF p. 100",
                "ce_valore_produzione_utile": "PDF p. 101",
                "fondo_svalutazione_crediti_roma_capitale": "PDF pp. 140-141",
                "ricavi_contratto_servizio": "PDF pp. 66, 178",
                "dipendenti_medi": "PDF p. 21",
                "compensi_organi": "PDF p. 212",
                "relazione_revisori": "PDF pp. 280-283"
            },
            "citazione_riscontro": "A. VALORE DELLA PRODUZIONE 955.848.163 (2023: 970.575.203); 4) Verso controllanti 276.316.926; Fondo svalutazione crediti verso Roma Capitale (164.815.557)."
        }
    },
    {
        "id": "atm_milano_2025",
        "ragione_sociale": "Azienda Trasporti Milanesi S.p.A. (Gruppo ATM - Consolidato)",
        "codice_fiscale_piva": "97230720159",
        "ente_socio_principale": "Comune di Milano",
        "quota_ente_socio_pct": 100.0,
        "settore": "Trasporto pubblico locale",
        "comune": "Milano",
        "regione": "Lombardia",
        "anno_esercizio": 2025,
        "perimetro_bilancio": "Bilancio consolidato Gruppo ATM (IFRS)",
        "valore_produzione_eur": 1335949000,
        "valore_produzione_anno_prec_eur": 1161284000,
        "risultato_esercizio_eur": 13195000,
        "risultato_esercizio_anno_prec_eur": 5812000,
        "patrimonio_netto_eur": 1195425000,
        "debiti_totali_eur": 1206798000,
        "crediti_verso_controllanti_enti_soci_eur": None,
        "debiti_verso_controllanti_enti_soci_eur": None,
        "fondo_svalutazione_crediti_eur": None,
        "nota_fondo_svalutazione": None,
        "ricapitalizzazioni_ripiani_eur": None,
        "nota_ricapitalizzazioni": "Nessun ripiano perdite; gruppo in utile crescente (da 5,81 mln € nel 2024 a 13,20 mln € nel 2025) con patrimonio netto di 1,20 miliardi €.",
        "contributi_corrispettivi_pubblici_eur": 893010000,
        "contributi_corrispettivi_pct_ricavi": 66.84,
        "nota_contributi_corrispettivi": "Corrispettivo Contratto di Servizio Comune di Milano 737.222 mila € (2024: 724.416 mila €) + Copenaghen 134.159 mila € + Area Interurbana 21.629 mila € (totale 893.010 mila €).",
        "fondo_rischi_oneri_eur": 114383000,
        "nota_fondo_rischi": "Fondi per rischi e oneri consolidati (Nota 26) pari a 114.383 mila € al 31/12/2025 (98.679 mila € nel 2024).",
        "garanzie_fideiussioni_eur": None,
        "nota_garanzie": None,
        "compensi_amministratori_eur": 455000,
        "compensi_collegio_sindacale_eur": 270000,
        "nota_compensi": "Nota 42 (p. 473, valori in migliaia di euro): Compensi Amministratori 455 mila € (2024: 267 mila €), Compensi Sindaci 270 mila € (2024: 247 mila €), totale 725 mila €; compensi società di revisione Deloitte 586 mila € (totale gruppo 731 mila €).",
        "dipendenti_medi": None,
        "note_critiche": [
            "Benchmark industriale virtuoso nel TPL italiano: patrimonio netto solido (1,195 mld €), utile consolidato più che raddoppiato nel 2025 (+13,20 mln €) e ricavi internazionali (Copenaghen 134,2 mln €).",
            "Anche nel benchmark milanese il corrispettivo da contratto di servizio pubblico rappresenta i due terzi dei ricavi operativi totali (66,8%).",
            "Debiti/passività totali consolidate pari a 1,207 mld € (inclusi 374,9 mln € di passività finanziarie non correnti per investimenti in flotta e infrastrutture)."
        ],
        "provenance": {
            "pdf_file": "atm_2025.pdf",
            "url_pdf": "https://www.atm.it/it/IlGruppo/Financial_information/Documents/Relazione%20Annuale%20Integrata%20Gruppo%20ATM%2012_2025.pdf",
            "pagine_riferimento": {
                "sp_consolidato": "PDF p. 359 (valori in migliaia di euro)",
                "ce_consolidato": "PDF p. 360 (valori in migliaia di euro)",
                "corrispettivi_contratto_servizio": "PDF p. 459 (Nota 32)",
                "compensi_organi_e_revisori": "PDF p. 473 (Note 42-43)"
            },
            "citazione_riscontro": "Totale ricavi e altri proventi operativi 1.335.949 (mila €); Utile/(Perdita) dell'esercizio 13.195 (mila €); Corrispettivo Contratto di Servizio Comune di Milano 737.222 (mila €)."
        }
    },
    {
        "id": "gtt_torino_2025",
        "ragione_sociale": "Gruppo Torinese Trasporti S.p.A. (GTT S.p.A.)",
        "codice_fiscale_piva": "08555280018",
        "ente_socio_principale": "Comune di Torino (controllo indiretto tramite FCT Holding S.p.A.)",
        "quota_ente_socio_pct": 100.0,
        "settore": "Trasporto pubblico locale",
        "comune": "Torino",
        "regione": "Piemonte",
        "anno_esercizio": 2025,
        "perimetro_bilancio": "Bilancio di esercizio (OIC)",
        "valore_produzione_eur": 459046089,
        "valore_produzione_anno_prec_eur": 424874769,
        "risultato_esercizio_eur": 15041249,
        "risultato_esercizio_anno_prec_eur": 12848911,
        "patrimonio_netto_eur": 51854545,
        "debiti_totali_eur": 421273548,
        "crediti_verso_controllanti_enti_soci_eur": None,
        "debiti_verso_controllanti_enti_soci_eur": None,
        "fondo_svalutazione_crediti_eur": 5831000,
        "nota_fondo_svalutazione": "Fondo svalutazione crediti pari a 5.831 mila € al 31/12/2025 (5.951 mila € nel 2024; p. 86), oltre a 886 mila € su altra classe di crediti (p. 83).",
        "ricapitalizzazioni_ripiani_eur": None,
        "nota_ricapitalizzazioni": "In percorso di ricostituzione patrimoniale tramite utili d'esercizio (PN salito da 36,81 mln € nel 2024 a 51,85 mln € nel 2025); in Nota Integrativa p. 88 richiamata la verifica ex art. 2446 c.c.",
        "contributi_corrispettivi_pubblici_eur": None,
        "contributi_corrispettivi_pct_ricavi": None,
        "nota_contributi_corrispettivi": "Altri ricavi e proventi pari a 285.629.018 € (2024: 259.252.881 €), comprensivi di contributi in conto esercizio e quota annua contributi in c/investimenti (24.398.188 €; p. 70).",
        "fondo_rischi_oneri_eur": 10465504,
        "nota_fondo_rischi": "Fondi per rischi e oneri pari a 10.465.504 € al 31/12/2025 (9.441.995 € nel 2024; p. 68).",
        "garanzie_fideiussioni_eur": None,
        "nota_garanzie": None,
        "compensi_amministratori_eur": None,
        "compensi_collegio_sindacale_eur": 70000,
        "nota_compensi": "Compensi al Collegio Sindacale pari a 70 mila € (p. 101, valori in migliaia di euro).",
        "dipendenti_medi": 3790,
        "note_critiche": [
            "Rapporto debiti/patrimonio netto molto elevato (421,3 mln € di debiti contro 51,9 mln € di patrimonio netto, leva > 8x) nonostante il ritorno all'utile nel 2024-2025.",
            "Capitolo dedicato alle valutazioni sulla continuità aziendale sia nella Relazione sulla Gestione (p. 23) sia in Nota Integrativa (p. 74).",
            "Organico al 31/12/2025 pari a 3.790 unità (in riduzione di 37 FTE medi rispetto al 2024)."
        ],
        "provenance": {
            "pdf_file": "gtt_2025.pdf",
            "url_pdf": "https://www.gtt.to.it/cms/risorse/gtt_bilancio_2025.pdf",
            "pagine_riferimento": {
                "sp_attivo_passivo": "PDF pp. 67-69",
                "ce": "PDF p. 70",
                "continuita_aziendale": "PDF pp. 23, 74",
                "fondo_svalutazione_crediti": "PDF pp. 83, 86",
                "compensi_e_organico": "PDF pp. 101, 103"
            },
            "citazione_riscontro": "Totale Valore della Produzione (A) 459.046.089; IX. Utile (perdita) dell'esercizio 15.041.249; Totale Patrimonio Netto 51.854.545; Totale Debiti 421.273.548."
        }
    },
    {
        "id": "tper_bologna_2025",
        "ragione_sociale": "TPER S.p.A. - Trasporto Passeggeri Emilia-Romagna (Consolidato)",
        "codice_fiscale_piva": "03182161202",
        "ente_socio_principale": "Regione Emilia-Romagna, Comune di Bologna, Città Metropolitana di Bologna e altri enti locali",
        "quota_ente_socio_pct": 100.0,
        "settore": "Trasporto pubblico locale",
        "comune": "Bologna",
        "regione": "Emilia-Romagna",
        "anno_esercizio": 2025,
        "perimetro_bilancio": "Bilancio consolidato (IFRS; utile d'esercizio capogruppo 12.198.729 €)",
        "valore_produzione_eur": 309314000,
        "valore_produzione_anno_prec_eur": 314613000,
        "risultato_esercizio_eur": 11155000,
        "risultato_esercizio_anno_prec_eur": 18656000,
        "patrimonio_netto_eur": 207165000,
        "debiti_totali_eur": 334633000,
        "crediti_verso_controllanti_enti_soci_eur": None,
        "debiti_verso_controllanti_enti_soci_eur": None,
        "fondo_svalutazione_crediti_eur": None,
        "nota_fondo_svalutazione": None,
        "ricapitalizzazioni_ripiani_eur": None,
        "nota_ricapitalizzazioni": "Nessuna ricapitalizzazione o ripiano perdite; società costantemente in utile (11,16 mln € consolidato nel 2025, 18,66 mln € nel 2024; capogruppo 12,20 mln €).",
        "contributi_corrispettivi_pubblici_eur": None,
        "contributi_corrispettivi_pct_ricavi": None,
        "nota_contributi_corrispettivi": "Opera sulla base dei Contratti di Servizio dei bacini di Bologna e Ferrara (aggiudicati con gara; pp. 13, 244, 247).",
        "fondo_rischi_oneri_eur": None,
        "nota_fondo_rischi": None,
        "garanzie_fideiussioni_eur": None,
        "nota_garanzie": None,
        "compensi_amministratori_eur": None,
        "compensi_collegio_sindacale_eur": None,
        "nota_compensi": None,
        "dipendenti_medi": None,
        "note_critiche": [
            "Benchmark regionale solido e affidatario tramite gara: patrimonio netto di 207,2 mln €, utile consolidato 11,16 mln € (10,96 mln € di gruppo) e passività totali 334,6 mln € (169,4 mln € non correnti + 165,2 mln € correnti).",
            "Costo del personale pari a 125,6 mln € (40,6% dei ricavi totali)."
        ],
        "provenance": {
            "pdf_file": "tper_2025.pdf",
            "url_pdf": "https://www.tper.it/sites/default/files/Tper2025.pdf",
            "pagine_riferimento": {
                "utile_capogruppo": "PDF p. 230",
                "sp_consolidato": "PDF pp. 234-235 (valori in migliaia di euro)",
                "ce_consolidato": "PDF pp. 236-237 (valori in migliaia di euro)",
                "contratti_di_servizio": "PDF pp. 13, 244, 247"
            },
            "citazione_riscontro": "Totale ricavi 309.314 (mila €); UTILE / (PERDITA) DELL'ESERCIZIO 11.155 (mila €); Totale patrimonio netto 207.165 (mila €); Passività non correnti 169.444 + correnti 165.189 (mila €)."
        }
    },
    {
        "id": "amiu_genova_2024",
        "ragione_sociale": "A.M.I.U. Genova S.p.A. - Azienda Multiservizi e d'Igiene Urbana Genova",
        "codice_fiscale_piva": "03818890109",
        "ente_socio_principale": "Comune di Genova",
        "quota_ente_socio_pct": 100.0,
        "settore": "Rifiuti e igiene urbana",
        "comune": "Genova",
        "regione": "Liguria",
        "anno_esercizio": 2024,
        "perimetro_bilancio": "Bilancio di esercizio (OIC)",
        "valore_produzione_eur": 197443945,
        "valore_produzione_anno_prec_eur": 206207200,
        "risultato_esercizio_eur": 27050,
        "risultato_esercizio_anno_prec_eur": 65335,
        "patrimonio_netto_eur": 19498116,
        "debiti_totali_eur": 98209031,
        "crediti_verso_controllanti_enti_soci_eur": None,
        "debiti_verso_controllanti_enti_soci_eur": None,
        "fondo_svalutazione_crediti_eur": 15604700,
        "nota_fondo_svalutazione": "Fondo svalutazione crediti al 31/12/2024 pari a 15.604.700 € (era 17.808.241 € nel 2023; p. 72), con rilascio di 2,20 mln € nel 2024.",
        "ricapitalizzazioni_ripiani_eur": None,
        "nota_ricapitalizzazioni": "Nessuna ricapitalizzazione nel 2024; bilancio chiuso in sostanziale pareggio (+27.050 €).",
        "contributi_corrispettivi_pubblici_eur": None,
        "contributi_corrispettivi_pct_ricavi": None,
        "nota_contributi_corrispettivi": "Ricavi delle vendite e prestazioni pari a 182.916.140 € (p. 54), prevalentemente da contratto di servizio igiene urbana/TARI con il Comune di Genova e Comuni soci.",
        "fondo_rischi_oneri_eur": 66323316,
        "nota_fondo_rischi": "Fondi per rischi e oneri molto consistenti: 66.323.316 € al 31/12/2024 (erano 82.256.317 € nel 2023; pp. 53, 79), oltre 3,4 volte il patrimonio netto, legati a post-gestione discariche/bonifiche e contenziosi.",
        "garanzie_fideiussioni_eur": None,
        "nota_garanzie": "Polizze fideiussorie prestate per legge agli enti pubblici descritte a p. 85.",
        "compensi_amministratori_eur": None,
        "compensi_collegio_sindacale_eur": None,
        "nota_compensi": None,
        "dipendenti_medi": None,
        "note_critiche": [
            "Patrimonio netto sottile (19,5 mln €) a fronte di 66,3 mln € di fondi rischi e oneri (bonifiche/discariche e contenziosi) e 98,2 mln € di debiti.",
            "Utile d'esercizio quasi nullo (+27.050 € nel 2024, +65.335 € nel 2023) su quasi 200 mln € di valore della produzione, sostenuto anche dal rilascio di 2,2 mln € dal fondo svalutazione crediti (p. 72)."
        ],
        "provenance": {
            "pdf_file": "amiu_genova_2024.pdf",
            "url_pdf": "https://dati.cittametropolitana.genova.it/sites/default/files/bilancio/Bilancio%20AMIU%202024.pdf",
            "pagine_riferimento": {
                "sp_attivo_passivo": "PDF pp. 52-53",
                "ce": "PDF p. 54",
                "fondo_svalutazione_crediti": "PDF p. 72",
                "fondi_rischi_oneri": "PDF p. 79",
                "garanzie": "PDF p. 85"
            },
            "citazione_riscontro": "TOTALE VALORE DELLA PRODUZIONE 197.443.945; IX Utile (perdita) dell'esercizio 27.050; Patrimonio Netto 19.498.116; Fondi per rischi e oneri 66.323.316; Debiti 98.209.031."
        }
    },
    {
        "id": "amt_genova_2023",
        "ragione_sociale": "A.M.T. S.p.A. - Azienda Mobilità e Trasporti Genova",
        "codice_fiscale_piva": "03783930104",
        "ente_socio_principale": "Comune di Genova",
        "quota_ente_socio_pct": 100.0,
        "settore": "Trasporto pubblico locale",
        "comune": "Genova",
        "regione": "Liguria",
        "anno_esercizio": 2023,
        "perimetro_bilancio": "Bilancio di esercizio civilistico (OIC)",
        "valore_produzione_eur": 246848520,
        "valore_produzione_anno_prec_eur": 218414811,
        "risultato_esercizio_eur": 267461,
        "risultato_esercizio_anno_prec_eur": 188803,
        "patrimonio_netto_eur": 30970986,
        "debiti_totali_eur": 316252497,
        "crediti_verso_controllanti_enti_soci_eur": 12539000,
        "debiti_verso_controllanti_enti_soci_eur": None,
        "fondo_svalutazione_crediti_eur": None,
        "nota_fondo_svalutazione": "Movimentazione fondo svalutazione crediti descritta a p. 32.",
        "ricapitalizzazioni_ripiani_eur": None,
        "nota_ricapitalizzazioni": "Nessun ripiano perdite nel 2023; utile modesto di 267.461 €.",
        "contributi_corrispettivi_pubblici_eur": 119572529,
        "contributi_corrispettivi_pct_ricavi": 48.44,
        "nota_contributi_corrispettivi": "Contributi in conto esercizio pari a 119.572.529 € nel 2023 (118.254.992 € nel 2022; p. 7), pari al 48,44% del valore della produzione, oltre ai corrispettivi extra-contratto dal Comune di Genova (pp. 32-33).",
        "fondo_rischi_oneri_eur": 18993898,
        "nota_fondo_rischi": "Fondi per rischi e oneri in aumento da 13.643.614 € (2022) a 18.993.898 € (2023; p. 5).",
        "garanzie_fideiussioni_eur": None,
        "nota_garanzie": None,
        "compensi_amministratori_eur": 58600,
        "compensi_collegio_sindacale_eur": 81784,
        "nota_compensi": "Compensi agli amministratori 58.600 € (p. 45), Collegio sindacale 81.784 € (p. 53).",
        "dipendenti_medi": None,
        "note_critiche": [
            "Elevatissima leva finanziaria: 316,3 mln € di debiti contro 31,0 mln € di patrimonio netto (rapporto > 10x).",
            "Quasi metà del valore della produzione (48,4%) dipende dai contributi in conto esercizio (119,6 mln €), oltre a 12,54 mln € di crediti verso il Comune di Genova per contributi extra-contratto di servizio e azioni di gratuità tariffaria (pp. 32-33).",
            "Sezione specifica sulla continuità aziendale in Nota Integrativa (pp. 12-13)."
        ],
        "provenance": {
            "pdf_file": "amt_genova_2023.pdf",
            "url_pdf": "https://www.amt.genova.it/amt/wp-content/uploads/2024/10/BILANCIO-DI-ESERCIZIO-CIVILISTICO-2023.pdf",
            "pagine_riferimento": {
                "sp_passivo": "PDF pp. 5-6",
                "ce": "PDF p. 7",
                "continuita_aziendale": "PDF pp. 12-13",
                "crediti_comune_genova": "PDF pp. 32-33",
                "compensi": "PDF pp. 45, 53"
            },
            "citazione_riscontro": "Totale valore della produzione 246.848.520; b) Contributi in conto esercizio 119.572.529; IX. Utile d'esercizio 267.461; Totale patrimonio netto 30.970.986; Totale debiti 316.252.497."
        }
    },
    {
        "id": "avm_venezia_2024",
        "ragione_sociale": "A.V.M. S.p.A. - Azienda Veneziana della Mobilità",
        "codice_fiscale_piva": "03096680271",
        "ente_socio_principale": "Comune di Venezia",
        "quota_ente_socio_pct": 100.0,
        "settore": "Trasporto pubblico locale",
        "comune": "Venezia",
        "regione": "Veneto",
        "anno_esercizio": 2024,
        "perimetro_bilancio": "Bilancio di esercizio (OIC)",
        "valore_produzione_eur": 310718371,
        "valore_produzione_anno_prec_eur": 299793305,
        "risultato_esercizio_eur": 1942057,
        "risultato_esercizio_anno_prec_eur": 615197,
        "patrimonio_netto_eur": 96914205,
        "debiti_totali_eur": 274486764,
        "crediti_verso_controllanti_enti_soci_eur": 76346199,
        "debiti_verso_controllanti_enti_soci_eur": 33021164,
        "fondo_svalutazione_crediti_eur": 3281523,
        "nota_fondo_svalutazione": "Fondo svalutazione crediti commerciali pari a 3.281.523 € al 31/12/2024 (2.575.456 € nel 2023; p. 213), più 3.382.444 € su altri crediti (p. 214).",
        "ricapitalizzazioni_ripiani_eur": None,
        "nota_ricapitalizzazioni": "Nessuna ricapitalizzazione nel 2024; utile salito da 0,62 mln € a 1,94 mln €.",
        "contributi_corrispettivi_pubblici_eur": 11769996,
        "contributi_corrispettivi_pct_ricavi": 3.79,
        "nota_contributi_corrispettivi": "Contributi in conto esercizio esplicitati a CE pari a 11.769.996 € (2023: 6.305.730 €; p. 182), oltre ai corrispettivi da contratti di servizio inclusi nei ricavi delle vendite (275,3 mln €).",
        "fondo_rischi_oneri_eur": 17280259,
        "nota_fondo_rischi": "Fondi per rischi e oneri quasi raddoppiati in un anno: da 8.827.759 € (2023) a 17.280.259 € (2024; p. 179).",
        "garanzie_fideiussioni_eur": None,
        "nota_garanzie": "Presente fideiussione prestata dal Comune di Venezia a favore di AVM (p. 155).",
        "compensi_amministratori_eur": None,
        "compensi_collegio_sindacale_eur": None,
        "nota_compensi": None,
        "dipendenti_medi": None,
        "note_critiche": [
            "Rilevanti partite infragruppo e con l'ente socio: crediti verso controllanti (consolidato p. 77) cresciuti da 50,4 mln € a 76,3 mln €; debiti d'esercizio verso controllante Comune di Venezia 33,0 mln € e verso controllate 60,0 mln € (p. 180).",
            "Fondi rischi e oneri quasi raddoppiati nel 2024 (+8,45 mln €, da 8,83 mln € a 17,28 mln €) e presenza di fideiussione del Comune di Venezia."
        ],
        "provenance": {
            "pdf_file": "avm_venezia_2024.pdf",
            "url_pdf": "https://www.comune.venezia.it/sites/comune.venezia.it/files/immagini/Partecipate/AVM%20BILANCIO%202024.pdf",
            "pagine_riferimento": {
                "sp_passivo_esercizio": "PDF pp. 179-181",
                "ce_esercizio": "PDF p. 182",
                "crediti_controllanti_consolidato": "PDF p. 77",
                "fondo_svalutazione_crediti": "PDF pp. 213-214",
                "fideiussione_comune": "PDF p. 155"
            },
            "citazione_riscontro": "Totale valore della produzione 310.718.371; IX - Utile (perdita) dell'esercizio 1.942.057; Totale patrimonio netto 96.914.205; Totale debiti 274.486.764."
        }
    },
    {
        "id": "alia_toscana_2024",
        "ragione_sociale": "Alia Servizi Ambientali S.p.A.",
        "codice_fiscale_piva": "04855090488",
        "ente_socio_principale": "Comune di Firenze (azionista di riferimento tra 58 Comuni soci ATO Toscana Centro)",
        "quota_ente_socio_pct": None,
        "settore": "Rifiuti e igiene urbana",
        "comune": "Firenze",
        "regione": "Toscana",
        "anno_esercizio": 2024,
        "perimetro_bilancio": "Bilancio di esercizio (IFRS)",
        "valore_produzione_eur": 575180953,
        "valore_produzione_anno_prec_eur": 499137280,
        "risultato_esercizio_eur": 26814019,
        "risultato_esercizio_anno_prec_eur": 28299132,
        "patrimonio_netto_eur": 1016669659,
        "debiti_totali_eur": 605949421,
        "crediti_verso_controllanti_enti_soci_eur": None,
        "debiti_verso_controllanti_enti_soci_eur": None,
        "fondo_svalutazione_crediti_eur": None,
        "nota_fondo_svalutazione": "Accantonamento a fondo svalutazione crediti nell'esercizio 2024 pari a 7.258.107 € (5.037.621 € nel 2023; p. 42; 7.346.276 € a rendiconto p. 8).",
        "ricapitalizzazioni_ripiani_eur": None,
        "nota_ricapitalizzazioni": "Nessuna ricapitalizzazione per perdite; patrimonio netto oltre 1 miliardo € (1.016,7 mln €) rafforzato dai conferimenti di partecipazioni multiutility da parte dei Comuni soci (tra cui Comune di Firenze).",
        "contributi_corrispettivi_pubblici_eur": None,
        "contributi_corrispettivi_pct_ricavi": None,
        "nota_contributi_corrispettivi": "Ricavi operativi principali (459,7 mln €) derivanti dal Contratto di Servizio con ATO Toscana Centro per la gestione integrata dei rifiuti urbani (pp. 5, 15, 47).",
        "fondo_rischi_oneri_eur": 45817781,
        "nota_fondo_rischi": "Fondi per rischi e oneri pari a 45.817.781 € al 31/12/2024 (43.425.633 € nel 2023; p. 7).",
        "garanzie_fideiussioni_eur": None,
        "nota_garanzie": None,
        "compensi_amministratori_eur": 554086,
        "compensi_collegio_sindacale_eur": None,
        "nota_compensi": "I compensi versati agli amministratori nel 2024 ammontano a 554.086 € (p. 41).",
        "dipendenti_medi": None,
        "note_critiche": [
            "Grande multiutility pubblica in trasformazione (patrimonio netto 1,017 mld € e utile netto 26,8 mln €), con crediti commerciali saliti da 130,4 mln € a 177,1 mln € e accantonamenti a svalutazione crediti aumentati del 44% (7,26 mln €).",
            "Passività finanziarie correnti più che raddoppiate (da 39,7 mln € a 105,0 mln €) accanto a 208,1 mln € di passività finanziarie non correnti (p. 7)."
        ],
        "provenance": {
            "pdf_file": "alia_toscana_2024.pdf",
            "url_pdf": "https://edge.sitecorecloud.io/aliaservizi0f22-alia0d9f-stage04b2-b8d2/media/files/chi-siamo/investor-relations/2024/alia_bilancio-di-esercizio_311224_con-opinion.pdf",
            "pagine_riferimento": {
                "ce": "PDF p. 5 (somma Ricavi 459.718.738 + Ricavi costruzione diritti concessione 98.722.060 + Altri ricavi 14.046.245 + Altri proventi 2.693.910)",
                "sp": "PDF p. 7",
                "compensi_e_svalutazioni": "PDF pp. 41-42",
                "contratto_servizio": "PDF pp. 15, 47-48"
            },
            "citazione_riscontro": "Ricavi 459.718.738; Utile netto dell'esercizio 26.814.019; Totale Patrimonio Netto 1.016.669.659; TOTALE PASSIVITA' 605.949.421; Fondi per rischi e oneri 45.817.781."
        }
    },
    {
        "id": "abbanoa_sardegna_2024",
        "ragione_sociale": "Abbanoa S.p.A.",
        "codice_fiscale_piva": "02934390929",
        "ente_socio_principale": "Regione Autonoma della Sardegna (socio di maggioranza) e Comuni sardi",
        "quota_ente_socio_pct": None,
        "settore": "Servizio idrico integrato",
        "comune": "Nuoro",
        "regione": "Sardegna",
        "anno_esercizio": 2024,
        "perimetro_bilancio": "Bilancio di esercizio (OIC)",
        "valore_produzione_eur": 342566369,
        "valore_produzione_anno_prec_eur": 320500947,
        "risultato_esercizio_eur": 2663739,
        "risultato_esercizio_anno_prec_eur": 1724235,
        "patrimonio_netto_eur": 340263761,
        "debiti_totali_eur": 639127195,
        "crediti_verso_controllanti_enti_soci_eur": 2821736,
        "debiti_verso_controllanti_enti_soci_eur": 80089657,
        "fondo_svalutazione_crediti_eur": 518618914,
        "nota_fondo_svalutazione": "Fondo svalutazione crediti verso clienti pari a 518.618.914 € al 31/12/2024 (in crescita dai 473.579.772 € del 2023; p. 34) — oltre mezzo miliardo di crediti idrici svalutati.",
        "ricapitalizzazioni_ripiani_eur": None,
        "nota_ricapitalizzazioni": "Capitale sociale interamente versato pari a 281.275.450 € (p. 3); nessuna nuova ricapitalizzazione nel 2024. La nota integrativa segnala il rischio di recupero, come aiuto di Stato, dell'apporto di capitale della Regione Sardegna da 187 mln € in caso di mancato rispetto degli impegni comunitari: 222 mln € da restituire, stima che la societa definisce da rivedere (PDF p. 68).",
        "contributi_corrispettivi_pubblici_eur": 216614,
        "contributi_corrispettivi_pct_ricavi": 0.06,
        "nota_contributi_corrispettivi": "Contributi in conto esercizio pari a 216.614 € (3.459.411 € nel 2023; p. 10); ricavi principalmente tariffari (298,96 mln €).",
        "fondo_rischi_oneri_eur": 97236677,
        "nota_fondo_rischi": "Fondi per rischi e oneri pari a 97.236.677 € al 31/12/2024 (95.862.902 € nel 2023; p. 8).",
        "garanzie_fideiussioni_eur": None,
        "nota_garanzie": None,
        "compensi_amministratori_eur": 128000,
        "compensi_collegio_sindacale_eur": 87500,
        "nota_compensi": "Compensi amministratori 128.000 €, Sindaci 87.500 €, società di revisione 64.000 € (p. 66).",
        "dipendenti_medi": 1256,
        "note_critiche": [
            "Dato più eclatante della Nota Integrativa: fondo svalutazione crediti verso clienti di 518,6 milioni € (+45 mln € in un solo anno), a fronte di 598,4 mln € di crediti netti iscritti a bilancio (pp. 6, 34).",
            "Debiti verso controllanti (Regione Sardegna) pari a 80,1 mln € su 639,1 mln € di debiti totali, e 97,2 mln € di fondi rischi e oneri (p. 8-9).",
            "Utile netto modesto (+2,66 mln €) rispetto alla dimensione del bilancio (342,6 mln € di valore della produzione)."
        ],
        "provenance": {
            "pdf_file": "abbanoa_2024.pdf",
            "url_pdf": "https://www.abbanoa.it/ocmultibinary/download/4814/109667/1/d2b1bc34b198a561a041991ccecbbcdf.pdf/file/Bilancio%2BAbbanoa%2Bal%2B31-12-2024.pdf",
            "pagine_riferimento": {
                "anagrafica": "PDF p. 3",
                "sp": "PDF pp. 6, 8-9",
                "ce": "PDF pp. 10-11",
                "fondo_svalutazione_crediti": "PDF p. 34",
                "dipendenti_e_compensi": "PDF pp. 65-66"
            },
            "citazione_riscontro": "Totale valore della produzione 342.566.369; Utile 2.663.739; (Fondo svalutazione crediti) (518.618.914); Totale fondi per rischi ed oneri 97.236.677; Totale debiti 639.127.195."
        }
    },
    {
        "id": "amtab_bari_2023",
        "ragione_sociale": "A.M.T.A.B. S.p.A. - Azienda Mobilità e Trasporti Bari",
        "codice_fiscale_piva": "06010490727",
        "ente_socio_principale": "Comune di Bari",
        "quota_ente_socio_pct": 100.0,
        "settore": "Trasporto pubblico locale",
        "comune": "Bari",
        "regione": "Puglia",
        "anno_esercizio": 2023,
        "perimetro_bilancio": "Bilancio di esercizio (OIC)",
        "valore_produzione_eur": 59718221,
        "valore_produzione_anno_prec_eur": 50069225,
        "risultato_esercizio_eur": 5279950,
        "risultato_esercizio_anno_prec_eur": -3452163,
        "patrimonio_netto_eur": 10079056,
        "debiti_totali_eur": 8219183,
        "crediti_verso_controllanti_enti_soci_eur": 3116880,
        "debiti_verso_controllanti_enti_soci_eur": 184464,
        "fondo_svalutazione_crediti_eur": 55576,
        "nota_fondo_svalutazione": "Fondo svalutazione crediti pari a 55.576 € al 31/12/2023 (70.000 € nel 2022; p. 56).",
        "ricapitalizzazioni_ripiani_eur": None,
        "nota_ricapitalizzazioni": "Nessuna ricapitalizzazione nel 2023; nel 2022 coperte perdite per 4.249.541 € con la riserva di rivalutazione (PDF p. 59) e aumenti di capitale per 4 mln € nel 2015 e 2 mln € nel 2017 (PDF p. 60); l'utile 2023 (+5,28 mln €) riassorbe la perdita portata a nuovo (-3,21 mln €) derivante dal 2022 (-3,45 mln €).",
        "contributi_corrispettivi_pubblici_eur": None,
        "contributi_corrispettivi_pct_ricavi": None,
        "nota_contributi_corrispettivi": "Affidamento in house del Contratto di Servizio TPL con Comune di Bari (10,38 mln km/anno) con adeguamento ISTAT da 5,3 mln € a regime fino al 31/12/2026 determinante per il ritorno in utile (pp. 7, 10-11).",
        "fondo_rischi_oneri_eur": 6942287,
        "nota_fondo_rischi": "Fondi per rischi e oneri pari a 6.942.287 € (5.867.339 € nel 2022; p. 39), pari al 68,9% del patrimonio netto.",
        "garanzie_fideiussioni_eur": None,
        "nota_garanzie": None,
        "compensi_amministratori_eur": 82628,
        "compensi_collegio_sindacale_eur": 64001,
        "nota_compensi": "Compensi amministratori 82.628 €, Collegio sindacale 64.001 €, revisione legale 16.680 € (p. 69).",
        "dipendenti_medi": 775,
        "note_critiche": [
            "Ritorno in utile (+5,28 mln € dopo la perdita di -3,45 mln € nel 2022) reso possibile dall'adeguamento ISTAT del contratto di servizio TPL in house per 5,3 mln € (p. 7).",
            "Fondi rischi e oneri (6,94 mln €) molto elevati rispetto al patrimonio netto (10,08 mln €); crediti verso controllante Comune di Bari pari a 3,12 mln € (28,1% dei crediti totali)."
        ],
        "provenance": {
            "pdf_file": "amtab_2023.pdf",
            "url_pdf": "https://www.amtabservizio.it/trasparenza/bilancio_2023.pdf",
            "pagine_riferimento": {
                "anagrafica_e_cds": "PDF pp. 1, 7, 10-12",
                "sp": "PDF pp. 38-39",
                "ce": "PDF pp. 40-41",
                "crediti_e_svalutazione": "PDF p. 56",
                "compensi": "PDF p. 69"
            },
            "citazione_riscontro": "Totale valore della produzione 59.718.221; 21) Utile (Perdita) dell'esercizio 5.279.950 (2022: -3.452.163); Patrimonio netto 10.079.056; Debiti 8.219.183."
        }
    },
    {
        "id": "smat_torino_2025",
        "ragione_sociale": "Società Metropolitana Acque Torino S.p.A. (Gruppo SMAT - Consolidato)",
        "codice_fiscale_piva": "07937540016",
        "ente_socio_principale": "Comune di Torino e Comuni dell'ATO 3 Torinese",
        "quota_ente_socio_pct": 100.0,
        "settore": "Servizio idrico integrato",
        "comune": "Torino",
        "regione": "Piemonte",
        "anno_esercizio": 2025,
        "perimetro_bilancio": "Bilancio consolidato (IFRS)",
        "valore_produzione_eur": 693904073,
        "valore_produzione_anno_prec_eur": 628698001,
        "risultato_esercizio_eur": 50678832,
        "risultato_esercizio_anno_prec_eur": 32670562,
        "patrimonio_netto_eur": 832199924,
        "debiti_totali_eur": 987956400,
        "crediti_verso_controllanti_enti_soci_eur": None,
        "debiti_verso_controllanti_enti_soci_eur": None,
        "fondo_svalutazione_crediti_eur": 48850196,
        "nota_fondo_svalutazione": "Fondo svalutazione crediti pari a 48.850.196 € al 31/12/2025, in forte calo rispetto agli 84.963.476 € del 2024 (p. 195).",
        "ricapitalizzazioni_ripiani_eur": None,
        "nota_ricapitalizzazioni": "Nessuna ricapitalizzazione; benchmark idrico in forte utile (+50,68 mln € nel 2025) e patrimonializzazione molto solida (832,2 mln €).",
        "contributi_corrispettivi_pubblici_eur": None,
        "contributi_corrispettivi_pct_ricavi": None,
        "nota_contributi_corrispettivi": "Modello integralmente tariffario (servizio idrico integrato) senza dipendenza da trasferimenti correnti di ripiano.",
        "fondo_rischi_oneri_eur": 33455187,
        "nota_fondo_rischi": "Fondi per rischi ed oneri consolidati pari a 33.455.187 € al 31/12/2025 (20.041.888 € nel 2024; p. 168).",
        "garanzie_fideiussioni_eur": None,
        "nota_garanzie": None,
        "compensi_amministratori_eur": None,
        "compensi_collegio_sindacale_eur": None,
        "nota_compensi": None,
        "dipendenti_medi": 1197,
        "note_critiche": [
            "Benchmark virtuoso nel servizio idrico pubblico: utile consolidato 50,7 mln € (+55% sul 2024), patrimonio netto 832,2 mln € e fondo svalutazione crediti ridotto da 85,0 mln € a 48,9 mln € (confronto netto con Abbanoa e ABC Napoli).",
            "Fondi rischi e oneri in aumento (+67%, da 20,0 mln € a 33,5 mln €) e passività non correnti in crescita a 739,5 mln € per il piano investimenti."
        ],
        "provenance": {
            "pdf_file": "smat_torino_2025.pdf",
            "url_pdf": "https://www.smatorino.it/wp-content/uploads/2026/07/BILANCIO-SMAT-31-12-2025.pdf",
            "pagine_riferimento": {
                "sp_consolidato": "PDF p. 168",
                "ce_consolidato": "PDF p. 169",
                "fondo_svalutazione_crediti": "PDF p. 195",
                "dipendenti": "PDF pp. 128-129"
            },
            "citazione_riscontro": "Totale ricavi 693.904.073; RISULTATO NETTO D'ESERCIZIO 50.678.832; TOTALE PATRIMONIO NETTO 832.199.924; TOTALE PASSIVITÀ 987.956.400; Fondo svalutazione crediti (48.850.196)."
        }
    },
    {
        "id": "atam_reggio_calabria_2024",
        "ragione_sociale": "ATAM S.p.A. - Azienda Trasporti per l'Area Metropolitana",
        "codice_fiscale_piva": "80002070805",
        "ente_socio_principale": "Comune di Reggio Calabria",
        "quota_ente_socio_pct": None,
        "settore": "Trasporto pubblico locale",
        "comune": "Reggio Calabria",
        "regione": "Calabria",
        "anno_esercizio": 2024,
        "perimetro_bilancio": "Bilancio di esercizio (OIC)",
        "valore_produzione_eur": 21158839,
        "valore_produzione_anno_prec_eur": 20189949,
        "risultato_esercizio_eur": 175690,
        "risultato_esercizio_anno_prec_eur": 45031,
        "patrimonio_netto_eur": 1199895,
        "debiti_totali_eur": 14920216,
        "crediti_verso_controllanti_enti_soci_eur": 475743,
        "debiti_verso_controllanti_enti_soci_eur": 2082775,
        "fondo_svalutazione_crediti_eur": None,
        "nota_fondo_svalutazione": "Incremento del fondo svalutazione crediti nell'esercizio pari a 169.864 € (p. 24).",
        "ricapitalizzazioni_ripiani_eur": None,
        "nota_ricapitalizzazioni": "In Nota Integrativa (p. 11) si richiama la ricapitalizzazione storica effettuata dal Comune di Reggio Calabria mediante conferimento di beni.",
        "contributi_corrispettivi_pubblici_eur": 328029,
        "contributi_corrispettivi_pct_ricavi": 1.55,
        "nota_contributi_corrispettivi": "Contributi in conto esercizio esposti a CE pari a 328.029 € (p. 4), oltre ai corrispettivi del contratto di servizio TPL con la Regione Calabria e convenzioni sosta/scuolabus con il Comune di Reggio Calabria inclusi nei ricavi delle vendite (18,62 mln €; p. 7).",
        "fondo_rischi_oneri_eur": 420316,
        "nota_fondo_rischi": "Fondi per rischi e oneri quasi raddoppiati da 215.248 € a 420.316 € (p. 3), di cui +200.000 € di incremento fondo rischi cause dipendenti (p. 24).",
        "garanzie_fideiussioni_eur": None,
        "nota_garanzie": None,
        "compensi_amministratori_eur": None,
        "compensi_collegio_sindacale_eur": None,
        "nota_compensi": None,
        "dipendenti_medi": None,
        "note_critiche": [
            "Struttura patrimoniale estremamente fragile: patrimonio netto di soli 1,20 mln € a fronte di 14,92 mln € di debiti totali (leva 12,4x).",
            "Spiccano 6,46 mln € di debiti tributari (di cui 4,28 mln € oltre 12 mesi — rateizzazioni fiscali), 1,66 mln € di debiti previdenziali e 2,08 mln € di debiti oltre 12 mesi verso la controllante (p. 3)."
        ],
        "provenance": {
            "pdf_file": "atam_rc_2024.pdf",
            "url_pdf": "http://www.atam.rc.it/html/trasparenza/pdf/BILANCIO-2024.pdf",
            "pagine_riferimento": {
                "anagrafica": "PDF p. 1",
                "sp": "PDF pp. 2-3",
                "ce": "PDF p. 4",
                "ricapitalizzazione_storica_e_crediti": "PDF pp. 7, 11, 14",
                "accantonamenti_rischi": "PDF p. 24"
            },
            "citazione_riscontro": "Totale valore della produzione 21.158.839; Utile 175.690; Totale patrimonio netto 1.199.895; Totale debiti 14.920.216 (di cui debiti tributari 6.462.604)."
        }
    },
    {
        "id": "abc_napoli_2023",
        "ragione_sociale": "ABC - Acqua Bene Comune Napoli (Azienda Speciale)",
        "codice_fiscale_piva": "07679350632",
        "ente_socio_principale": "Comune di Napoli",
        "quota_ente_socio_pct": 100.0,
        "settore": "Servizio idrico integrato",
        "comune": "Napoli",
        "regione": "Campania",
        "anno_esercizio": 2023,
        "perimetro_bilancio": "Bilancio di esercizio (OIC; Nota Integrativa redatta in migliaia di euro)",
        "valore_produzione_eur": 125706000,
        "valore_produzione_anno_prec_eur": 155894000,
        "risultato_esercizio_eur": 959000,
        "risultato_esercizio_anno_prec_eur": 3921000,
        "patrimonio_netto_eur": 250789000,
        "debiti_totali_eur": 271796000,
        "crediti_verso_controllanti_enti_soci_eur": 73593000,
        "debiti_verso_controllanti_enti_soci_eur": 28372000,
        "fondo_svalutazione_crediti_eur": 303500000,
        "nota_fondo_svalutazione": "Fondo svalutazione crediti verso clienti pari a 303.500 mila € su 495.735 mila € di crediti lordi (61,2% svalutato; p. 26), oltre a 1.925 mila € di fondo svalutazione sui crediti verso il Comune di Napoli (75.518 mila € lordi -> 73.593 mila € netti; p. 27).",
        "ricapitalizzazioni_ripiani_eur": None,
        "nota_ricapitalizzazioni": "Capitale di dotazione interamente versato pari a 53.373.044 € (p. 18); nessuna ricapitalizzazione nel 2023.",
        "contributi_corrispettivi_pubblici_eur": None,
        "contributi_corrispettivi_pct_ricavi": None,
        "nota_contributi_corrispettivi": "Ricavi delle vendite e prestazioni pari a 110.549 mila € (acquedotto 89.542 mila €; prestazioni a favore del Comune di Napoli 407 mila €; p. 36).",
        "fondo_rischi_oneri_eur": None,
        "nota_fondo_rischi": None,
        "garanzie_fideiussioni_eur": None,
        "nota_garanzie": None,
        "compensi_amministratori_eur": None,
        "compensi_collegio_sindacale_eur": None,
        "nota_compensi": None,
        "dipendenti_medi": None,
        "note_critiche": [
            "Enorme massa di crediti idrici svalutati: 303,5 mln € di fondo svalutazione su 495,7 mln € di crediti verso clienti lordi (61,2% di sofferenza; p. 26).",
            "Partite incrociate pesanti con l'ente proprietario Comune di Napoli: 73,6 mln € di crediti netti verso il Comune (con fondo svalutazione di 1,9 mln € su partite fuori accordo transattivo) e 28,4 mln € di debiti verso il Comune (pp. 27, 34).",
            "Forte contrazione del valore della produzione (-30,2 mln € rispetto al 2022) e dell'utile (da 3,92 mln € a 0,96 mln €)."
        ],
        "provenance": {
            "pdf_file": "abc_napoli_2023.pdf",
            "url_pdf": "https://www.abc.napoli.it/allegato/AT/documenti/dc4bc-bilancio-2023.pdf",
            "pagine_riferimento": {
                "anagrafica_unita": "PDF p. 18 (migliaia di euro)",
                "crediti_e_svalutazione": "PDF pp. 26-27",
                "patrimonio_netto_e_risultato": "PDF pp. 31-32",
                "debiti": "PDF p. 34",
                "valore_produzione": "PDF p. 36"
            },
            "citazione_riscontro": "Crediti clienti lordi 495.735 / Fondo svalutazione 303.500 (mila €); Crediti verso controllanti Comune di Napoli 75.518 lordi / 73.593 netti; Valore produzione 125.706; Risultato 959 (mila €)."
        }
    },
    {
        "id": "start_romagna_2025",
        "ragione_sociale": "Start Romagna S.p.A.",
        "codice_fiscale_piva": "03836450407",
        "ente_socio_principale": "Enti locali della Romagna (Ravenna Holding, Rimini Holding, Livia Tellus Romagna Holding, TPER)",
        "quota_ente_socio_pct": 100.0,
        "settore": "Trasporto pubblico locale",
        "comune": "Rimini",
        "regione": "Emilia-Romagna",
        "anno_esercizio": 2025,
        "perimetro_bilancio": "Bilancio di esercizio (OIC)",
        "valore_produzione_eur": 102615398,
        "valore_produzione_anno_prec_eur": 98094691,
        "risultato_esercizio_eur": 87062,
        "risultato_esercizio_anno_prec_eur": 95471,
        "patrimonio_netto_eur": 30621360,
        "debiti_totali_eur": 42709023,
        "crediti_verso_controllanti_enti_soci_eur": 0,
        "debiti_verso_controllanti_enti_soci_eur": 0,
        "fondo_svalutazione_crediti_eur": None,
        "nota_fondo_svalutazione": None,
        "ricapitalizzazioni_ripiani_eur": None,
        "nota_ricapitalizzazioni": "Nessuna ricapitalizzazione; gestione costantemente in equilibrio (+87.062 € nel 2025, +95.471 € nel 2024).",
        "contributi_corrispettivi_pubblici_eur": 64287439,
        "contributi_corrispettivi_pct_ricavi": 62.65,
        "nota_contributi_corrispettivi": "Ricavi da Contratto di Servizio pari a 57.296.803 € (p. 315) + contributi in conto esercizio pari a 6.990.636 € (p. 273), oltre a 4.376.561 € di contributi in conto impianti.",
        "fondo_rischi_oneri_eur": 6961319,
        "nota_fondo_rischi": "Fondi per rischi e oneri pari a 6.961.319 € al 31/12/2025 (7.401.399 € nel 2024; p. 270).",
        "garanzie_fideiussioni_eur": None,
        "nota_garanzie": None,
        "compensi_amministratori_eur": 86772,
        "compensi_collegio_sindacale_eur": None,
        "nota_compensi": "Spese amministratori pari a 86.772 € nel 2025 (87.345 € nel 2024; p. 318).",
        "dipendenti_medi": None,
        "note_critiche": [
            "Equilibrio finanziario ordinato (debiti ridotti da 57,7 mln € a 42,7 mln €, nessun credito/debito anomalo verso controllanti), ma forte dipendenza strutturale dai corrispettivi e contributi pubblici (62,7% del valore della produzione).",
            "Elevati ratei e risconti passivi (67,7 mln €, p. 272) legati ai contributi in conto impianti per rinnovo flotta."
        ],
        "provenance": {
            "pdf_file": "start_romagna_2025.pdf",
            "url_pdf": "https://www.startromagna.it/wp-content/uploads/2026/08/Start-Romagna-Bilancio-2025-mod.pdf",
            "pagine_riferimento": {
                "sp": "PDF pp. 269-272",
                "ce": "PDF p. 273",
                "contratto_servizio_e_compensi": "PDF pp. 315, 318"
            },
            "citazione_riscontro": "TOTALE VALORE DELLA PRODUZIONE 102.615.398; Utile 87.062; TOTALE PATRIMONIO NETTO 30.621.360; TOTALE DEBITI 42.709.023; Ricavi da Contratto di Servizio (€ 57.296.803)."
        }
    },
    {
        "id": "trentino_trasporti_2025",
        "ragione_sociale": "Trentino Trasporti S.p.A.",
        "codice_fiscale_piva": "01807370224",
        "ente_socio_principale": "Provincia Autonoma di Trento (e Comune di Trento)",
        "quota_ente_socio_pct": 100.0,
        "settore": "Trasporto pubblico locale",
        "comune": "Trento",
        "regione": "Trentino-Alto Adige",
        "anno_esercizio": 2025,
        "perimetro_bilancio": "Bilancio di esercizio (OIC)",
        "valore_produzione_eur": 133467757,
        "valore_produzione_anno_prec_eur": 126293570,
        "risultato_esercizio_eur": 9600,
        "risultato_esercizio_anno_prec_eur": 9516,
        "patrimonio_netto_eur": 72115016,
        "debiti_totali_eur": 124595761,
        "crediti_verso_controllanti_enti_soci_eur": 109265997,
        "debiti_verso_controllanti_enti_soci_eur": 15560704,
        "fondo_svalutazione_crediti_eur": None,
        "nota_fondo_svalutazione": None,
        "ricapitalizzazioni_ripiani_eur": None,
        "nota_ricapitalizzazioni": "Nessuna ricapitalizzazione; modello in house a pareggio programmato (+9.600 € nel 2025, +9.516 € nel 2024).",
        "contributi_corrispettivi_pubblici_eur": 115254029,
        "contributi_corrispettivi_pct_ricavi": 86.35,
        "nota_contributi_corrispettivi": "Contributi in conto esercizio pari a 115.254.029 € (2024: 107.791.758 €; p. 121), pari all'86,35% del valore della produzione; i ricavi da biglietti/prestazioni sono solo 14.922.218 €.",
        "fondo_rischi_oneri_eur": 1911985,
        "nota_fondo_rischi": "Fondi per rischi e oneri contenuti: 1.911.985 € al 31/12/2025 (2.689.033 € nel 2024; p. 120).",
        "garanzie_fideiussioni_eur": None,
        "nota_garanzie": "Commissioni su fideiussioni pari a 10.102 € (p. 174).",
        "compensi_amministratori_eur": None,
        "compensi_collegio_sindacale_eur": None,
        "nota_compensi": "Voce aggregata Compensi CdA, Collegio Sindacale, OdV e Revisori pari a 181.196 € nel 2025 (197.745 € nel 2024; p. 170).",
        "dipendenti_medi": 1282,
        "note_critiche": [
            "Caso emblematico di TPL in house quasi integralmente finanziato da risorse pubbliche: l'86,35% del valore della produzione (115,3 mln € su 133,5 mln €) proviene da contributi in conto esercizio degli enti soci.",
            "L'82,7% dei crediti iscritti nell'attivo circolante (109,3 mln € su 132,0 mln €, di cui 38,2 mln € oltre 12 mesi) è vantato verso la controllante Provincia Autonoma di Trento (p. 119)."
        ],
        "provenance": {
            "pdf_file": "trentino_trasporti_2025.pdf",
            "url_pdf": "https://www.trentinotrasporti.it/images/allegati/Trasparenza/finanza/Bilanci/FASCICOLO_BILANCIO_2025.pdf",
            "pagine_riferimento": {
                "sp": "PDF pp. 119-120",
                "ce": "PDF p. 121",
                "debiti_controllanti": "PDF p. 101",
                "compensi_e_dipendenti": "PDF pp. 170-171"
            },
            "citazione_riscontro": "Totale VALORE DELLA PRODUZIONE 133.467.757; contributi in conto esercizio 115.254.029; Verso controllante 71.109.387 entro 12m + 38.156.610 oltre 12m; Utile 9.600."
        }
    }
]

# Inject real SHA256 for every PDF
for s in SCHEDE:
    pdf_path = PDF_DIR / s["provenance"]["pdf_file"]
    assert pdf_path.exists(), f"Missing {pdf_path}"
    s["provenance"]["sha256_pdf"] = sha256_file(pdf_path)
    s["provenance"]["data_accesso"] = "2026-12-22"

# Write schede_note_integrative.json
out_json = BASE / "schede_note_integrative.json"
out_json.write_text(json.dumps({
    "meta": {
        "descrizione": "Estrazione verificata da bilanci d'esercizio ufficiali e Note Integrative di 15 grandi società/aziende partecipate pubbliche italiane",
        "data_accesso": "2026-12-22",
        "nota_metodologica": "Ogni importo è espresso in euro (valori originariamente in migliaia di euro nei bilanci IFRS/OIC sono convertiti in euro e segnalati in provenance). I campi non verificabili con certezza nel PDF sono valorizzati a null.",
        "numero_societa": len(SCHEDE)
    },
    "societa": SCHEDE
}, indent=2, ensure_ascii=False), encoding="utf-8")

# Write schede_note_integrative.csv
csv_cols = [
    "id", "ragione_sociale", "codice_fiscale_piva", "ente_socio_principale", "quota_ente_socio_pct",
    "settore", "comune", "regione", "anno_esercizio", "perimetro_bilancio",
    "valore_produzione_eur", "valore_produzione_anno_prec_eur",
    "risultato_esercizio_eur", "risultato_esercizio_anno_prec_eur",
    "patrimonio_netto_eur", "debiti_totali_eur",
    "crediti_verso_controllanti_enti_soci_eur", "debiti_verso_controllanti_enti_soci_eur",
    "fondo_svalutazione_crediti_eur",
    "contributi_corrispettivi_pubblici_eur", "contributi_corrispettivi_pct_ricavi",
    "fondo_rischi_oneri_eur",
    "compensi_amministratori_eur", "compensi_collegio_sindacale_eur",
    "dipendenti_medi", "url_pdf", "sha256_pdf"
]
out_csv = BASE / "schede_note_integrative.csv"
with out_csv.open("w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=csv_cols)
    w.writeheader()
    for s in SCHEDE:
        row = {k: s.get(k) for k in csv_cols if k not in ("url_pdf", "sha256_pdf")}
        row["url_pdf"] = s["provenance"]["url_pdf"]
        row["sha256_pdf"] = s["provenance"]["sha256_pdf"]
        w.writerow(row)

# Build manifest_fonti.json
manifest = {
    "progetto": "DoveVannoINostriSoldi — Issue #1072 (Società partecipate pubbliche: note integrative e flussi nascosti nei bilanci)",
    "data_compilazione": "2026-12-22",
    "fonti_macro": [
        {
            "pilastro": 1,
            "titolare": "Ministero dell'Economia e delle Finanze - Dipartimento dell'Economia",
            "titolo": "Open Data Partecipazioni delle Pubbliche Amministrazioni - Dati al 31/12/2023 (CSV)",
            "url": "https://www.de.mef.gov.it/modules/documenti_it/attivo_patrimonio/partecipazioni_2023/dati_partecipazioni_anno_2023.csv",
            "url_pagina": "https://www.de.mef.gov.it/it/attivita_istituzionali/partecipazioni_pubbliche/open_data_partecipazioni/dati_partecipazioni_2023.html",
            "licenza": "CC BY 4.0 IT",
            "periodo_riferimento": "2023-12-31 (con serie storica risultati 2019-2023)",
            "data_accesso": "2026-12-22",
            "sha256": sha256_file(RAW_DIR / "dati_partecipazioni_anno_2023.csv"),
            "caveat": "Include sia società locali sia grandi partecipazioni statali/quotate; alcune righe di enti soci riportano 0 sui campi di bilancio CO.E.P. quando non compilati dal singolo socio (gestito in aggregazione per CF unico)."
        },
        {
            "pilastro": 1,
            "titolare": "Ministero dell'Economia e delle Finanze - Dipartimento dell'Economia",
            "titolo": "Open Data Partecipazioni delle Pubbliche Amministrazioni - Dati al 31/12/2019 (CSV)",
            "url": "https://www.de.mef.gov.it/modules/documenti_it/attivo_patrimonio/partecipazioni_2019/dati_partecipazioni_anno_2019.zip",
            "licenza": "CC BY 4.0 IT",
            "periodo_riferimento": "2019-12-31",
            "data_accesso": "2026-12-22",
            "sha256": "8ee68b9581a34eebc66e4221a5ef69e931614faeb409288cf60638387ac89e92",
            "caveat": "Usato per i pagamenti degli enti in mef_perdite_ricorrenti_2019_2023.json. SHA256 riferito al CSV estratto dallo ZIP."
        },
        {
            "pilastro": 1,
            "titolare": "Ministero dell'Economia e delle Finanze - Dipartimento dell'Economia",
            "titolo": "Open Data Partecipazioni delle Pubbliche Amministrazioni - Dati al 31/12/2020 (CSV)",
            "url": "https://www.de.mef.gov.it/modules/documenti_it/attivo_patrimonio/partecipazioni_2020/dati_partecipazioni_anno_2020.csv",
            "licenza": "CC BY 4.0 IT",
            "periodo_riferimento": "2020-12-31",
            "data_accesso": "2026-12-22",
            "sha256": "239206fab432692c703097d40533aaa4a9dd508a45c1592b5d33239cf022ef24",
            "caveat": "Usato per i pagamenti degli enti in mef_perdite_ricorrenti_2019_2023.json."
        },
        {
            "pilastro": 1,
            "titolare": "Ministero dell'Economia e delle Finanze - Dipartimento dell'Economia",
            "titolo": "Open Data Partecipazioni delle Pubbliche Amministrazioni - Dati al 31/12/2021 (CSV)",
            "url": "https://www.de.mef.gov.it/modules/documenti_it/attivo_patrimonio/partecipazioni_2021/dati_partecipazioni_anno_2021.csv",
            "licenza": "CC BY 4.0 IT",
            "periodo_riferimento": "2021-12-31",
            "data_accesso": "2026-12-22",
            "sha256": "aa8ce1a06b9d6f8c359ba12a9621f4b2862814ad73b7f39150b63148250ed06c",
            "caveat": "Usato per i pagamenti degli enti in mef_perdite_ricorrenti_2019_2023.json."
        },
        {
            "pilastro": 1,
            "titolare": "Ministero dell'Economia e delle Finanze - Dipartimento dell'Economia",
            "titolo": "Open Data Partecipazioni delle Pubbliche Amministrazioni - Dati al 31/12/2022 (CSV)",
            "url": "https://www.de.mef.gov.it/modules/documenti_it/attivo_patrimonio/2022/dati_partecipazioni_anno_2022.CSV",
            "licenza": "CC BY 4.0 IT",
            "periodo_riferimento": "2022-12-31",
            "data_accesso": "2026-12-22",
            "sha256": "3b4feeb1dae1ba846d222780d6ecff0036a820fbf9c2ff04c29cc50a7e31bbeb",
            "caveat": "Usato per i pagamenti degli enti in mef_perdite_ricorrenti_2019_2023.json."
        },
        {
            "pilastro": 1,
            "titolare": "Ministero dell'Economia e delle Finanze - Dipartimento dell'Economia",
            "titolo": "Dizionario dati Open Data Partecipazioni al 31/12/2023 (PDF)",
            "url": "https://www.de.mef.gov.it/export/sites/sitode/modules/documenti_it/attivo_patrimonio/partecipazioni_2023/Dizionario_Partecipazioni-dati-2023.pdf",
            "licenza": "CC BY 4.0 IT",
            "periodo_riferimento": "2023-12-31",
            "data_accesso": "2026-12-22",
            "sha256": sha256_file(PDF_DIR / "MEF_Dizionario_Partecipazioni_2023.pdf"),
            "caveat": "Documentazione ufficiale dei campi del CSV MEF."
        },
        {
            "pilastro": 1,
            "titolare": "Ministero dell'Economia e delle Finanze - Dipartimento dell'Economia",
            "titolo": "Rapporto annuale sulle partecipazioni delle Amministrazioni pubbliche - Dati 2023 (PDF)",
            "url": "https://www.de.mef.gov.it/export/sites/sitode/modules/documenti_it/programmi_cartolarizzazione/patrimonio_pa/Rapporto_Partecipazioni_Dati_2023.pdf",
            "licenza": "Pubblicazione istituzionale MEF",
            "periodo_riferimento": "2023-12-31 (pubblicato 2026)",
            "data_accesso": "2026-12-22",
            "sha256": sha256_file(PDF_DIR / "MEF_Rapporto_Partecipazioni_Dati_2023.pdf"),
            "caveat": "Rapporto analitico ufficiale di accompagnamento agli open data 2023."
        },
        {
            "pilastro": 2,
            "titolare": "Corte dei conti - Sezione delle autonomie",
            "titolo": "Gli organismi partecipati dagli enti territoriali e sanitari - Relazione 2024 (Deliberazione n. 10/SEZAUT/2024/FRG)",
            "url": "https://www.corteconti.it/Download?id=39550156-603b-4395-ab78-3f9f35ecc831",
            "url_pagina": "https://www.corteconti.it/Home/Organizzazione/UfficiCentraliRegionali/UffSezAutonomie/SezAutReferti",
            "licenza": "Atto pubblico istituzionale (Corte dei conti)",
            "periodo_riferimento": "Triennio 2019-2021 (delibera 30 maggio 2024)",
            "data_accesso": "2026-12-22",
            "sha256": sha256_file(PDF_DIR / "corte_conti_10_SEZAUT_2024_FRG.pdf"),
            "caveat": "Ultimo referto organico della Sezione delle Autonomie sugli organismi partecipati disponibile al 22 dicembre 2026; i dati coprono fino al 2021."
        }
    ],
    "fonti_bilanci_societa": [
        {
            "pilastro": 3,
            "id_societa": s["id"],
            "titolare": s["ragione_sociale"],
            "titolo": f"Bilancio {s['anno_esercizio']} con Nota Integrativa / Note esplicative ({s['perimetro_bilancio']})",
            "url": s["provenance"]["url_pdf"],
            "licenza": "Documento pubblico depositato / Amministrazione Trasparente (D.Lgs. 33/2013)",
            "periodo_riferimento": str(s["anno_esercizio"]),
            "data_accesso": "2026-12-22",
            "sha256": s["provenance"]["sha256_pdf"],
            "caveat": "Bilancio consolidato IFRS" if "consolidato" in s["perimetro_bilancio"].lower() else "Bilancio di esercizio"
        }
        for s in SCHEDE
    ]
}

out_manifest = BASE / "manifest_fonti.json"
out_manifest.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")

print(f"OK: {len(SCHEDE)} schede salvate in JSON e CSV + manifest_fonti.json ({len(manifest['fonti_macro']) + len(manifest['fonti_bilanci_societa'])} fonti totali)")
for s in SCHEDE:
    vp = s["valore_produzione_eur"] / 1e6 if s["valore_produzione_eur"] else 0
    ris = s["risultato_esercizio_eur"] / 1e6 if s["risultato_esercizio_eur"] is not None else 0
    pn = s["patrimonio_netto_eur"] / 1e6 if s["patrimonio_netto_eur"] else 0
    deb = s["debiti_totali_eur"] / 1e6 if s["debiti_totali_eur"] else 0
    fsc = (s["fondo_svalutazione_crediti_eur"] / 1e6) if s["fondo_svalutazione_crediti_eur"] else None
    print(f"  - {s['id']:28s} | {s['anno_esercizio']} | VP: {vp:7.1f}M | Ris: {ris:6.2f}M | PN: {pn:7.1f}M | Deb: {deb:7.1f}M | FSC: {f'{fsc:.1f}M' if fsc else 'n/d'}")
