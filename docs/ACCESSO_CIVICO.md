# Accesso civico generalizzato per ente

- `/enti/[codice]/accesso-civico`: recapiti, tre passi e anteprima della richiesta
  (art. 5, comma 2, d.lgs. 33/2013) composta nel browser, tempi e rimedi. La
  lettera identifica chi chiede e cosa, senza riportare le regole di legge.
- In inglese l'interfaccia è tradotta (`public/i18n/en/enti--accesso-civico.json`),
  la lettera resta in italiano perché va a un ente italiano.

## Dati

- Contatti: IndicePA (AgID, CC BY 4.0), letti in diretta. La PEC IndicePA non è
  necessariamente l'indirizzo per l'accesso civico e la pagina la etichetta come tale.
- Procedure: `src/data/generated/accesso-civico-procedure.json`, curate a mano dalla
  pagina ufficiale di ciascun ente. Perimetro: Presidenza del Consiglio, ministeri,
  Avvocatura dello Stato e Comuni capoluogo di Regione (Trento compresa).
- Ente assente dal file: «Non verificata». Al 1° gennaio 2027 lo è Potenza: la
  voce «Accesso civico generalizzato» del sito non ha contenuto.
- MCP: `dati_sito` con `code=accesso-civico-procedure`. Email e PEC escono
  `[oscurato]`, come ogni indirizzo che passa da `dati_sito`; fonte e moduli online
  restano leggibili.

## Aggiornare una procedura

1. Aprire la pagina ufficiale dell'ente, non un sito di terzi. `ente` è la
   denominazione di IndicePA, con le sole maiuscole normalizzate.
2. Riportare solo recapiti che la pagina (o il suo modulo) indica per l'accesso
   civico generalizzato, non per quello semplice o per il riesame.
3. Aggiornare `fonte` e `verificatoIl`. Se non si conferma, togliere la voce.
4. `documento`: quando serve la copia del documento, `null` se la fonte non lo dice.
   `destinatario`: obbligatorio se la fonte non pubblica un recapito unico.

## Ricontrollare le fonti

Si lancia a mano, non c'è un workflow programmato:

```bash
node scripts/etl/accesso_civico_check.mjs
```

Un codice IPA come argomento ne controlla uno solo. Apre ogni fonte e i suoi
allegati e cerca gli indirizzi salvati. Non riscrive i dati.

- `confermata`: gli indirizzi ci sono.
- `raggiungibile`: nessun indirizzo da cercare, la fonte risponde. Il contenuto
  non è verificato.
- `cambiata`: un indirizzo manca, o fonte o modulo online danno 404. Lo script esce con errore.
- `illeggibile`: il sito rifiuta o non risponde (Milano rifiuta i browser
  automatici). Conta come errore solo se `verificatoIl` ha più di 180 giorni.

## Privacy

I dati di chi compila restano nello stato del componente: nessun elemento `<form>`,
nessuna richiesta di rete, nessun salvataggio. Il link `mailto:` porta solo
destinatario e oggetto.
