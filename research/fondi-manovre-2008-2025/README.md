# Che fine fanno i fondi nuovi delle leggi di bilancio, 2008-2025

Questa cartella segue 557 fondi creati dalle leggi di bilancio dal 2008 al 2025 e controlla nei rendiconti dello Stato quanto è stato stanziato e quanto è stato pagato, anno per anno, fino al 2025. Da queste tabelle nasce la pagina `/studi/fondi-manovre`: `scripts/etl/fondi_manovre.py` le trasforma, senza rete, in `src/data/generated/fondi-manovre.json`.

Riguarda la parte della issue #1070 sui fondi stanziati che restano inutilizzati. Non riguarda le stime delle relazioni tecniche né i risparmi previsti.

## Che cosa si riesce a leggere

Un fondo si segue bene solo quando ha un capitolo di bilancio tutto suo. Per questo i fondi che si leggono sono 160 su 557.

| Come si legge il fondo | 2008-2014 | 2015-2018 | 2019-2025 | Totale |
| --- | ---: | ---: | ---: | ---: |
| Leggibile | 26 | 50 | 84 | 160 |
| Capitolo condiviso | 14 | 20 | 92 | 126 |
| Da ripartire o tolto | 34 | 27 | 59 | 120 |
| Girato alla Presidenza del Consiglio | 2 | 6 | 57 | 65 |
| Diviso fra molti capitoli | 0 | 0 | 2 | 2 |
| Capitolo indicato, conto non ricostruito | 0 | 0 | 24 | 24 |
| Senza capitolo | 17 | 14 | 29 | 60 |
| Totale | 93 | 117 | 347 | 557 |

- **Leggibile:** il capitolo contiene solo i soldi del fondo, compresi i rifinanziamenti successivi. Se un altro fondo della tabella indica lo stesso capitolo, lo dice la nota
- **Capitolo condiviso:** ci sono anche soldi di altre norme. Per 89 fondi la tabella riporta il pagato minimo e massimo compatibile con i conti. Quando coincidono, il pagato del fondo è noto
- **Da ripartire o tolto:** il capitolo serve a passare i soldi ad altri, oppure i soldi sono stati tolti in corso d'anno. Zero sul capitolo di partenza non vuol dire non speso, quindi conta la colonna `esito`
- **Girato alla Presidenza del Consiglio:** nel conto del ministero "pagato" vuol dire trasferito. Per 43 di questi fondi la tabella riporta anche quanto ha impegnato e pagato la Presidenza
- **Capitolo indicato, conto non ricostruito:** una fonte o il nome indicano un capitolo, ma la quota del fondo non è stata separata dal resto

## I 120 fondi da ripartire o tolti

| Esito | 2008-2014 | 2015-2018 | 2019-2025 | Totale |
| --- | ---: | ---: | ---: | ---: |
| Spostato su altri capitoli | 13 | 1 | 30 | 44 |
| Usato per lo scopo del fondo | 0 | 20 | 0 | 20 |
| Tagliato o usato per altro | 1 | 6 | 12 | 19 |
| Tagliato nel 2008 | 14 | 0 | 0 | 14 |
| In gran parte non usato | 1 | 0 | 7 | 8 |
| Pagato dal capitolo | 1 | 0 | 4 | 5 |
| Nessun pagamento sul capitolo | 4 | 0 | 0 | 4 |
| Rinviato agli anni dopo | 0 | 0 | 2 | 2 |
| Spostato, arrivo non trovato | 0 | 0 | 2 | 2 |
| Non trovato | 0 | 0 | 2 | 2 |

L'esito riassume il caso prevalente. Per 104 fondi una nota spiega il resto, per gli altri 16 c'è solo l'esito. "In gran parte non usato" vuol dire che lo stanziamento è andato per lo più in economia.

## I 160 fondi leggibili

| Quota pagata dello stanziato | 2008-2014 | 2015-2018 | 2019-2025 | Totale |
| --- | ---: | ---: | ---: | ---: |
| 90% o più | 14 | 20 | 30 | 64 |
| Dal 50 al 90% | 4 | 12 | 18 | 34 |
| Dal 2 al 50% | 3 | 7 | 17 | 27 |
| Meno del 2% | 5 | 11 | 19 | 35 |
| Stanziati (milioni) | 5.979 | 6.582 | 10.732 | |
| Pagati (milioni) | 2.750 | 5.379 | 7.989 | |

Le tre colonne non si possono confrontare tra loro e le percentuali non valgono per tutti i fondi. I 160 non sono un campione: sono quelli che si leggono. I fondi più recenti, inoltre, hanno avuto meno tempo per pagare.

Sei esempi scelti per mostrare casi diversi, con le cifre lette sul capitolo del fondo. Non rappresentano tutti i fondi:

| Fondo | Stanziati (milioni) | Pagati (milioni) | Legame con il capitolo |
| --- | ---: | ---: | --- |
| Vittime dell'amianto (2008, comma 244) | 302,0 | 300,7 | dedotto |
| Numero unico di emergenza 112 (2019, comma 982) | 123,4 | 123,4 | dedotto |
| Asili nido e scuole dell'infanzia (2020, comma 59) | 700,0 | 317,8 | diretto |
| Investimenti turistici (2022, comma 368) | 244,0 | 86,2 | diretto |
| Infrastrutture ad alto rendimento (2023, comma 461) | 100,0 | 0,0 | diretto |
| Materiale donato alle scuole con le raccolte punti (2023, comma 70) | 65,0 | 0,0 | dedotto |

Le cifre dicono che da quel capitolo non sono usciti pagamenti, o ne sono usciti meno dello stanziato. Non dicono perché. Dove il motivo non è scritto in una fonte, la tabella non lo indica. Per gli investimenti turistici, a fine 2025 altri 138,0 milioni erano nei residui, cioè non ancora pagati.

## I tagli di metà 2008

Il decreto-legge 93/2008, che ha tolto l'ICI sulla prima casa e detassato gli straordinari, all'articolo 5 ha ridotto molte autorizzazioni di spesa per coprire i costi. Tra queste ci sono sedici fondi nati pochi mesi prima con la legge finanziaria 2008 e con un capitolo riconosciuto nei conti.

- Quattordici hanno perso tutto lo stanziamento dell'anno, 151,25 milioni in totale
- Il fondo contro i reati sugli animali ha perso 0,5 milioni
- Il fondo per il trasporto pubblico locale ha perso 113 milioni, rimessi nello stesso anno da un altro decreto di variazione, cioè un decreto del ministero dell'Economia (DMT 98144)

Quindici fondi sono nell'elenco 1 allegato alla legge di conversione, con gli importi che si leggono nei conti ([dossier del Senato](https://www.parlamento.it/service/PDF/PDFServer/BGT/00736672.pdf), pagine 87-92). Per le navi passeggeri (comma 210) la riga del dossier stampa 5 milioni, ma il totale della colonna torna solo con 1. Il fondo per la responsabilità sociale delle imprese è tolto invece dal comma 9 dello stesso articolo. L'elenco riduce anche altri due fondi di questa ricerca senza un capitolo riconosciuto: rete idrica, 30 milioni, e sport di cittadinanza, 20 milioni.

Nei conti il taglio passa da un solo decreto di variazione (DMT 94704), che toglie 1.718,55 milioni a 91 capitoli. Di questi, 702,5 vanno ai rimborsi ICI ai Comuni e 115 a un fondo di reintegro. Il testo del decreto di variazione non è stato trovato: il collegamento con il DL 93/2008 si basa sulla coincidenza di voci e importi. Non si può dire che i soldi di un singolo fondo siano andati all'ICI, perché i tagli coprono più misure insieme.

## File

| File | Contenuto |
| --- | --- |
| `data/fondi.csv` | 557 fondi, uno per riga: norma, capitolo, prova del legame, come si legge, importi, esito, limiti |
| `data/fondi_anni.csv` | i conti dei capitoli anno per anno, in centesimi di euro, con file e pagina del PDF |
| `data/tagli_2008.csv` | i 93 capitoli del decreto di variazione 94704 del 2008, in centesimi di euro |
| `data/decreti_2025.csv` | le 63 misure della manovra 2025 per cui la legge prevede un decreto attuativo: conti del capitolo nel 2025, in euro, presenza negli elenchi della Camera e passaggio dei soldi alla Presidenza del Consiglio |
| `sources/manifest.json` | indirizzo, byte e SHA-256 dei 217 PDF dei rendiconti e dei 28 file della Presidenza, più i documenti citati come prova del legame |
| `scripts/leggi_conti.py` | lettore dei PDF |
| `scripts/verifica.py` | controlli |

In `fondi.csv` gli importi sono in milioni di euro. Una cella vuota vuol dire che il dato non è disponibile o non si può attribuire al fondo, mai zero. `previsto_mln` è la somma scritta nel comma fino al 2025. Per le manovre 2008-2018 un importo annuo permanente è contato una volta sola, quindi può essere più basso dello stanziato. `stanziato_mln` è lo stanziamento definitivo e `pagato_mln` è la somma dei pagamenti in competenza e in conto residui.

## Fonti

- **Soldi:** Ragioneria generale dello Stato, conti consuntivi per capitolo dei rendiconti 2008-2025, in PDF. Per i fondi girati, conti finanziari 2019-2025 della Presidenza del Consiglio
- **Legame fra comma e capitolo:** stati di previsione dei disegni di legge di bilancio e dossier parlamentari, citati per sigla e pagina
- **Norme:** Normattiva, leggi di bilancio (fino al 2016 leggi finanziarie e di stabilità), testi in vigore al 1° gennaio. Per la manovra 2012 alcuni commi, già cambiati prima di entrare in vigore, sono letti nel testo votato
- **Decreti attuativi:** banca dati del Dipartimento per il programma di Governo, esportata il 26 dicembre 2026. Copre le manovre dal 2019
- **Periodo:** esercizi 2008-2025, con frequenza annuale
- **Osservazione:** 28 dicembre 2026. La data di pubblicazione dei singoli PDF non è indicata sui file
- **Licenza:** i PDF non dichiarano una licenza. La [nota di copyright della Ragioneria](https://www.rgs.mef.gov.it/VERSIONE-I/copyright/index.html) chiede di citare la fonte e, per usi a fini di lucro, un permesso scritto. Qui ci sono i valori letti e gli indirizzi, non i PDF

## Metodo

1. I commi delle leggi sono stati letti due volte da agenti AI, che hanno segnato i fondi nuovi con importi e citazioni
2. Per ogni fondo è stato cercato il capitolo. Il legame è `diretto` quando una fonte ufficiale scrive comma e capitolo insieme. È `dedotto` quando si basa su nome, importo e anno
3. Le cifre dei capitoli sono copiate dai PDF con uno script. Quelle della tabella si ricalcolano dalle righe annuali
4. L'esito dei fondi da ripartire o tolti viene dai decreti di variazione stampati nei rendiconti e, quando c'è, dalla fonte in `url_esito`

## Controlli

```bash
python3 research/fondi-manovre-2008-2025/scripts/verifica.py             # dati, somme e tabelle di questa pagina
python3 research/fondi-manovre-2008-2025/scripts/verifica.py --scarica   # scarica i 217 PDF (290 MB) e controlla gli SHA-256
python3 research/fondi-manovre-2008-2025/scripts/verifica.py --pdf       # rilegge ogni cifra dai PDF, serve pdftotext
```

- Il 28 dicembre 2026 i 217 PDF sono stati riscaricati dagli indirizzi del manifest e 18.737 cifre su 18.737 sono risultate uguali: 18.513 dei conti annuali e 224 delle 32 misure del 2025 con un capitolo proprio. Un secondo lettore, scritto a parte e basato sulla posizione delle parole nella pagina, dà le stesse cifre
- In ogni riga annuale lo stanziamento iniziale più le variazioni dà il definitivo. Pagato, da pagare ed economie danno lo stesso totale
- Due letture separate dei capitoli hanno scelto lo stesso capitolo per 92 fondi su 93 nel 2008-2014 e per 114 su 117 nel 2015-2018. I casi diversi sono stati decisi sui conti
- La rilettura alla cieca di 210 commi del 2008-2014 non ha trovato cifre sbagliate. Quella di 200 commi delle manovre 2017-2026 ha trovato 6 errori, nessuno sugli importi usati nelle somme

## Limiti

- Pagato vuol dire uscito dal bilancio dello Stato, non arrivato al destinatario finale
- 418 legami su 497 sono dedotti. Sono letture fatte da un'AI e controllate da un'altra lettura o sui conti, non una fonte ufficiale
- In un capitolo possono entrare residui di un altro. Lo script confronta i residui di fine anno con quelli di inizio dell'anno dopo e rifiuta un fondo leggibile se non coincidono. Fanno eccezione 2 fondi del 2008 (articolo 2, commi 322 e 508) da cui i residui sono usciti, e la nota lo dice
- Il pagato delle misure 2025 è quello sugli stanziamenti dell'anno. Restano fuori 12,2 milioni pagati nel 2025 su residui degli anni prima, nei capitoli 1313, 7729 e 1527
- `decreti_2025.csv` guarda solo il 2025, `fondi.csv` tutta la vita del capitolo. Per questo i commi 105, 367, 736 e 758 hanno un capitolo proprio nella prima tabella e condiviso nella seconda
- Le 63 misure sono quelle individuate nei dossier della Camera, senza una riconciliazione atto per atto. Il fondo per il riversamento del credito di ricerca (comma 460) è in `fondi.csv` e non tra le 63
- Tra le 32 misure del 2025 con un capitolo proprio, 9 sono passate alla Presidenza del Consiglio. Per il ministero sono 37,7 milioni pagati, ma non vuol dire che siano arrivati ai destinatari
- I conti della Presidenza del Consiglio letti qui vanno dal 2019 al 2025, e nessun fondo leggibile di quegli anni risulta tra le sue entrate. Per gli anni prima il controllo si basa su nome e codice del capitolo, quindi qualche trasferimento può essere rimasto tra i pagati
- Alcune economie sono somme da iscrivere negli anni dopo. Se tornano sul capitolo, lo stanziato le conta due volte. Il caso più grande è il fondo italiano per il clima (2022, comma 488), con 840 milioni del 2022
- Nella legge finanziaria 2009 (203/2008) non sono stati trovati fondi nuovi, quindi le manovre sono 17
- Alcuni commi riscrivono un fondo già previsto o raccolgono soldi già stanziati, come le zone franche urbane (2008) e il fondo EXPO (2014). Dove è stato visto, lo dice la nota
- L'elenco dei fondi viene solo dalle leggi di bilancio. Tra il 2009 e il 2012 molte misure stavano in decreti-legge separati, che qui mancano
- Per le manovre 2008-2018 non si sa quali decreti attuativi siano stati adottati, perché la banca dati ufficiale parte dal 2019
- La colonna `decreto` è compilata per 86 fondi delle manovre 2019-2025 e riporta lo stato al 26 dicembre 2026
- "Non trovato" nella colonna `decreto` vuol dire che la ricerca non ha trovato l'atto, non che l'atto non esista
- Una somma non pagata può essere stata tolta da una legge, rinviata o usata altrove. Da sola non dimostra uno spreco, un ritardo colpevole o un errore
- La tabella dei decreti, le letture dei commi e la ricostruzione dei decreti di variazione non sono in questa cartella: qui ci sono gli esiti e le loro fonti
