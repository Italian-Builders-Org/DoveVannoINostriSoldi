# Accesso civico generalizzato per ente

- `/enti/[codice]/accesso-civico`: recapiti, tre passi e anteprima della richiesta
  (art. 5, comma 2, d.lgs. 33/2013) composta nel browser, tempi e rimedi. La
  lettera identifica chi chiede e cosa, senza riportare le regole di legge.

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

## Privacy

I dati di chi compila restano nello stato del componente: nessun elemento `<form>`,
nessuna richiesta di rete, nessun salvataggio. Il link `mailto:` porta solo
destinatario e oggetto.
