# Redditi e variabili IRPEF su base comunale

## Perimetro

Lo snapshot integra il rilascio ufficiale MEF riferito all'**anno d'imposta
2024** e alle **dichiarazioni 2025**. Espone, per Comune e per aggregazioni
provinciali e regionali:

- numero di contribuenti;
- reddito complessivo e relativa frequenza;
- reddito imponibile e relativa frequenza;
- **imposta netta dichiarata** e relativa frequenza;
- addizionale regionale dovuta e relativa frequenza;
- addizionale comunale dovuta e relativa frequenza.

Questi dati descrivono variabili dichiarative. L'imposta netta non è il gettito
fiscale totale, non è un incasso di cassa e non viene sottratta alle spese o al
saldo dei Conti Pubblici Territoriali.

## Release bloccata

| Elemento | Valore verificato |
| --- | --- |
| Catalogo | <https://www1.finanze.gov.it/finanze/analisi_stat/public/index.php?opendata=yes> |
| CSV ZIP | <https://www1.finanze.gov.it/finanze/analisi_stat/public/v_4_0_0/contenuti/Redditi_e_principali_variabili_IRPEF_su_base_comunale_CSV_2024.zip> |
| Pubblicazione | 23 aprile 2026 |
| ZIP | 1.028.668 byte · SHA-256 `75cecc95d72b76cda545666154e95ab414df1983f8a0eeef72915862ef4e8cb7` |
| Membro CSV | 2.313.404 byte · SHA-256 `c521886138d24e19df8a09b46b09fcb9b6f86966868783ea416295561930041c` |
| Formato | US-ASCII, CRLF, separatore `;` |
| Nota metodologica | <https://www1.finanze.gov.it/finanze/analisi_stat/public/v_4_0_0/contenuti/nota_metodologica_2024.pdf> |
| Definizioni | <https://www1.finanze.gov.it/finanze/analisi_stat/public/v_4_0_0/contenuti/definizione_variabili_2024_irpef.pdf> |
| Licenza | CC BY 3.0 · attribuzione `MEF – Dipartimento delle Finanze` |

Il MEF non pubblica un checksum firmato: gli hash sono impronte calcolate dal
progetto sulla versione osservata, non firme dell'editore. Il source lock
versiona anche i 52 header in ordine. L'header ufficiale termina con un
anomalo `; ` e viene quindi letto come 53 celle, mentre tutti i 7.897 record
hanno 52 campi. L'ETL accetta soltanto questa anomalia esatta e rifiuta ogni
altra colonna aggiunta, rimossa o riordinata.

## Quattro tempi diversi

- **Anno d'imposta:** 2024, periodo economico delle variabili.
- **Anno delle dichiarazioni:** 2025. Il MEF assegna il contribuente al Comune
  del domicilio fiscale al 31 dicembre dell'anno di presentazione.
- **Pubblicazione della fonte:** 23 aprile 2026.
- **Osservazione dello snapshot:** quando il progetto ha acquisito e verificato
  questi byte; non sostituisce nessuno dei tre tempi precedenti.

Le addizionali seguono inoltre le regole e il domicilio fiscale al 1° gennaio
2024 indicati nelle definizioni MEF. Per questo un'addizionale può comparire in
un Comune diverso da quello che un lettore assocerebbe alla dichiarazione.

## Definizioni e segreto statistico

`Numero contribuenti` include le persone fisiche ricavate da Redditi, 730 e,
per i non dichiaranti, CU; può includere soggetti con reddito lordo zero o con
soli redditi soggetti a imposta sostitutiva. Non coincide quindi con la
frequenza del reddito complessivo.

Il `reddito complessivo`, il `reddito imponibile`, l'`imposta netta` e le
addizionali mantengono il significato delle definizioni ufficiali. In
particolare, l'imposta netta corrisponde all'imposta lorda meno detrazioni e
crediti previsti dalla dichiarazione; la UI la chiama sempre **imposta netta
dichiarata**.

Per proteggere il segreto statistico, il MEF oscura le frequenze inferiori a 4
e i relativi importi; può oscurare anche un'ulteriore occorrenza. Una cella
vuota diventa quindi `null`, mai zero. Un importo letterale `0` resta invece un
valore pubblicato: può rappresentare un ammontare inferiore all'unità di euro.

Gli aggregati che includono celle oscurate espongono soltanto il subtotale
noto, il numero di righe soppresse e lo stato `partial`. Non vengono stimati o
ricostruiti valori mancanti.

## Frontalieri e fascia di confine con la Svizzera

Nei Comuni entro circa 20 km dal confine con la Svizzera molti residenti
lavorano oltreconfine. Per i lavoratori frontalieri previsti dall'accordo tra
Italia e Svizzera del 23 dicembre 2020 (ratificato con
[legge 13 giugno 2023, n. 83](https://www.gazzettaufficiale.it/eli/id/2023/06/30/23G00087/SG))
il reddito da lavoro dipendente svolto in Svizzera non entra nelle dichiarazioni
IRPEF che il MEF aggrega su base comunale, oppure ne copre solo una parte.

Nei territori più vicini al confine il numero di contribuenti e i redditi
dichiarati possono quindi risultare più bassi rispetto ai residenti. È un
limite legale della fonte, non un errore di pubblicazione; DVNS non modifica i
valori MEF.

### Elenco ufficiale e flag per Comune

I Comuni della fascia sono quelli dell'**Allegato B** della procedura
amichevole firmata il 22 dicembre 2023 dalle autorità competenti italiana e
svizzera, in vigore dal 1° gennaio 2024 e pubblicata dal MEF
([PDF firmato](https://www.finanze.gov.it/export/sites/finanze/.galleries/Documenti/Varie/20231222-procedura-amichevole-elenco-comuni-frontiera-firmata.pdf)).
L'Allegato 1 del decreto-legge 9 agosto 2024, n. 113 rinvia a questo elenco ed
elenca i Comuni aggiunti rispetto agli elenchi cantonali del 1974.

| Elemento | Valore |
| --- | --- |
| PDF | 13.484.945 byte · SHA-256 `851ecb2c0009c85b9602df11ac5fedc46afe63d3fc8786632229026f756b3fba` · 20 pagine scansionate, allegato B alle pagine 11-20 |
| Righe dell'elenco | 518, in 12 Province di Lombardia, Piemonte, Trentino-Alto Adige e Valle d'Aosta |
| Comuni IRPEF 2024 | 517: Ronago e Uggiate-Trevano sono confluiti in Uggiate con Ronago (013256) |
| Trascrizione | `scripts/etl/specs/mef-swiss-border-municipalities-2024.transcription.csv` |
| Artefatto | `src/data/generated/mef-swiss-border-municipalities-2024.json` |

Il PDF non ha uno strato di testo. La trascrizione nasce da un OCR in due
passate, poi ogni nome è stato abbinato al Comune ISTAT della stessa Provincia
al 31/12/2023 e le righe non identiche sono state controllate a vista. CAP e
distanza dal confine non sono trascritti. L'ETL
`scripts/etl/mef_swiss_border_municipalities.py` ricontrolla offline:
numerazione continua da 1 a 518, codici unici, Provincia, nome uguale
all'elenco ISTAT, ordine alfabetico per Provincia come nel documento, presenza
di tutti i Comuni dell'Allegato 1 del DL 113/2024 e successioni dichiarate
verso i codici IRPEF. Con `--pdf` verifica anche byte e hash del PDF scaricato.

```bash
python3 scripts/etl/mef_swiss_border_municipalities.py --check
```

Il flag segue il criterio oggettivo della fascia, non l'effetto misurato:
l'effetto è forte in alcune decine di Comuni vicini al confine e piccolo nella
media della fascia. DVNS non stima né ricostruisce il reddito mancante. Il
flag compare come `territory.swissBorderZone` nei Comuni dell'API, del dataset
MCP `mef_irpef_comunale`, nella scheda Comune, nella tabella di
`/territori/irpef` e nella classifica per contribuenti di `/patrimonio`.

## Copertura e aggregazioni

Il file contiene 7.896 Comuni univoci, 107 Province, 20 Regioni e una riga
residuale `Mancante/errata` con 5.305 contribuenti. La riga residuale viene
conservata nella riconciliazione nazionale, ma non è distribuita fra territori
e non compare in graduatorie o risultati geografici.

I codici ISTAT restano stringhe per non perdere gli zeri iniziali. Le Province
derivano dalle prime tre cifre del codice comunale e devono avere una sola
sigla e una sola Regione. Il codice Regione `04` aggrega le due etichette
provinciali di Trento e Bolzano sotto il nome canonico
`Trentino-Alto Adige/Südtirol`, conservando le etichette sorgente nella
provenienza.

Le somme vengono calcolate dall'ETL e ricostruite indipendentemente dal
contratto TypeScript. Ogni divergenza fra Comune, Provincia, Regione, totale
assegnato, residuo e totale nazionale interrompe il caricamento.

## Artefatti e aggiornamento

Il manifest `scripts/etl/specs/mef-irpef-2024.source.json` è l'autorità per
URL, licenza, dimensioni, hash, formato, schema e copertura. L'ETL produce:

- `src/data/generated/mef-irpef-2024.meta.json`, sidecar piccolo per
  provenienza e source health;
- `src/data/generated/mef-irpef-2024.data.json`, dati comunali compatti e
  aggregati riconciliati.

Il sidecar contiene l'hash dei byte canonici dell'artefatto dati. Il source
lock conserva inoltre dimensione e hash dell'output revisionato: una coppia
data/meta modificata in modo autoconsistente non può quindi superare
`--check` senza un aggiornamento esplicito del lock. La validazione offline non
usa la rete:

```bash
python3 scripts/etl/mef_irpef_municipal_snapshot.py \
  --spec scripts/etl/specs/mef-irpef-2024.source.json \
  --input /percorso/Redditi_e_principali_variabili_IRPEF_2024.zip \
  --meta-output src/data/generated/mef-irpef-2024.meta.json \
  --data-output src/data/generated/mef-irpef-2024.data.json \
  --observed-at 2026-08-21T00:00:00Z

python3 scripts/etl/mef_irpef_municipal_snapshot.py --check \
  --spec scripts/etl/specs/mef-irpef-2024.source.json \
  --meta-output src/data/generated/mef-irpef-2024.meta.json \
  --data-output src/data/generated/mef-irpef-2024.data.json
```

Un nuovo anno o una modifica di hash, schema, licenza o definizioni richiede
una revisione del source lock. Il workflow di discovery non ripunta
automaticamente il manifest e non sovrascrive l'ultimo snapshot valido.

## Superficie pubblica

- pagina server-rendered `/territori/irpef`;
- API territoriale paginata `/api/territori/irpef`;
- dataset MCP read-only `mef_irpef_comunale`.

La richiesta iniziale restituisce soltanto le 20 Regioni. Province e Comuni
sono filtrati e paginati, con un massimo di 100 righe. Il file comunale completo
non viene serializzato nel browser né esposto come resource MCP.

Non sono pubblicate classifiche pro capite. Un futuro denominatore dovrà essere
un rilascio ISTAT bloccato e coerente per anno; residenti e contribuenti restano
popolazioni differenti.
