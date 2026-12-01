/** Body of «Fonti e limiti» on the Comune dossier and on the comparison: the same sources and limits. */
export function ComuniSources() {
  return (
    <>
      <p>
        Ogni asse del grafico è un indicatore ufficiale. La mediana dei comuni
        confrontabili vale 100. Contiamo solo la distanza dal gruppo di pari: non
        assegniamo un punteggio di rischio.
      </p>
      <ul>
        <li>SIOPE · pagamenti e incassi di cassa.</li>
        <li>Geografia ISTAT · definizione del gruppo di pari.</li>
        <li>OpenCivitas · spesa storica rispetto allo standard, se collegabile.</li>
        <li>IRPEF MEF · contribuenti, misure e fasce di reddito, se collegabili.</li>
        <li>ANAC · profilo appalti dell’ente, se pubblicato.</li>
        <li>MIM · sedi scolastiche; PNRR ReGiS localizzato + slice asili.</li>
        <li>BDAP · autonomia finanziaria, fondo crediti e rigidità di bilancio: non ancora disponibili.</li>
      </ul>
      <p>
        Zero, dato mancante e fuori perimetro restano distinti. La scheda completa dell’ente
        è disponibile nella sezione Enti e società.
      </p>
    </>
  );
}
