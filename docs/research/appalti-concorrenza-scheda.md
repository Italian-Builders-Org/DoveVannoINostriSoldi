# Studio sulla concorrenza negli appalti: campione e scheda di codifica

Riferimenti: issue #1039. Script: `scripts/etl/appalti_campione_disciplinari.py`,
`scripts/etl/appalti_formule_simulazione.py`. Test: `tests/etl/test_appalti_*.py`.

Requisiti e formule del punteggio economico non sono pubblicati in forma strutturata. Stanno nel
disciplinare di gara e nei verbali. Per misurarli si legge a mano un campione di disciplinari.

## Campione

- Universo: lotti CIG ANAC da 40.000 euro in su, esclusi gli affidamenti diretti (non hanno
  disciplinare) e i lotti senza sezione regionale.
- Strati: natura (lavori, servizi, forniture) x fascia di valore (40-140 mila, 140 mila-1 mln,
  1-5 mln, 5 mln e oltre) x macroarea (Nord Ovest, Nord Est, Centro, Sud e Isole). In tutto 48 strati.
- Estrazione: al massimo 5 gare per strato, con seme fisso, quindi circa 240 gare. Uno strato con
  meno gare si prende tutto.
- Peso: ogni gara rappresenta `gare dello strato / gare estratte`. Le stime nazionali usano questo peso.
- Doppia codifica: il 20% di ogni strato, almeno una gara, viene codificato da due persone diverse
  che non vedono la codifica dell'altra.

Lo script produce il file del campione già pronto da compilare, con le colonne della scheda.

## Scheda di codifica

| Campo | Valori |
|---|---|
| esperienza_richiesta | si, no, non indicato |
| esperienza_anni | numero di anni su cui contare i contratti analoghi |
| esperienza_importo_minimo | euro richiesti in contratti analoghi |
| esperienza_su_base_gara | importo minimo diviso base di gara (si calcola dopo) |
| committenti_ammessi | pubblici e privati, solo pubblici, non indicato |
| fatturato_specifico, fatturato_globale | euro, 0 se non richiesto |
| certificazioni | elenco separato da punto e virgola (ISO 9001, ISO 14001, ...) |
| soa_categorie | solo per i lavori |
| criterio | solo prezzo, qualità e prezzo, costo del ciclo di vita |
| peso_prezzo | punti su 100 |
| tipo_formula | uno dei codici sotto |
| parametri_formula | per esempio X=0,90 oppure alfa=0,5 oppure tetto=20% |
| fornitore_uscente_noto | si, no |
| note, codificatore | testo libero, sigla di chi codifica |

### Codici della formula economica

| Codice | Formula | Come riconoscerla |
|---|---|---|
| LIN | lineare sul ribasso, R / Rmax | punti proporzionali al ribasso offerto |
| PMIN | prezzo minimo su prezzo offerto, Pmin / Pi | punti in base al rapporto tra i prezzi |
| BIL | bilineare con soglia sulla media, coefficiente X | due tratti, la parola "media" e un coefficiente tra 0,80 e 0,90 |
| CONC | concava, (R / Rmax) elevato ad alfa < 1 | esponente minore di 1 o radice |
| TETTO | punteggio pieno oltre un ribasso fisso | soglia di ribasso in percentuale |
| ALTRO | altra formula | trascrivere la formula in note |
| ND | non indicata | il disciplinare non riporta la formula |

## Controllo di coerenza

Sulle gare codificate due volte si calcola il kappa di Cohen per ogni campo a categorie
(`tipo_formula`, `criterio`, `committenti_ammessi`, `esperienza_richiesta`). Sotto 0,70 si
rivedono insieme le istruzioni e le gare in disaccordo prima di continuare. Per i campi numerici si
guarda la quota di valori identici.

## Simulazione delle formule

Scenario: tre offerte con ribasso 10, 20 e 30%. Punti economici su 30 (il peso del prezzo più
frequente negli avvisi TED a lotto unico 2024-2026):

| Formula | 10% | 20% | 30% | Divario 30-10 |
|---|---|---|---|---|
| Lineare | 10,00 | 20,00 | 30,00 | 20,00 |
| Prezzo minimo | 23,33 | 26,25 | 30,00 | 6,67 |
| Bilineare X = 0,90 | 13,50 | 27,00 | 30,00 | 16,50 |
| Bilineare X = 0,85 | 12,75 | 25,50 | 30,00 | 17,25 |
| Concava (radice) | 17,32 | 24,49 | 30,00 | 12,68 |
| Con tetto al 20% | 15,00 | 30,00 | 30,00 | 15,00 |

Il divario dice quanti punti separano l'offerta più bassa da quella meno conveniente. Più è piccolo,
più l'offerta tecnica decide la gara. Un divario basso protegge da ribassi anomali ma toglie peso al
prezzo: va letto insieme al servizio che poi viene reso, non da solo.

Il tetto è assoluto: un'offerta unica con il 15% di ribasso prende 0,75 del punteggio economico,
mentre con le altre formule l'offerta unica prende sempre il massimo.

Le righe della simulazione hanno una fonte propria (`dvns_simulazione_formule`) e vanno caricate
accanto agli altri indicatori. Non sono dati osservati.

## Incrocio con i dati osservati

Quando ci saranno i dati ANAC Aggiudicazioni, per ogni gara codificata si aggiungono numero di
offerte, ribasso di aggiudicazione, ribasso medio e se ha vinto l'offerta più bassa. Il confronto
per tipo di formula usa i pesi del campione.
