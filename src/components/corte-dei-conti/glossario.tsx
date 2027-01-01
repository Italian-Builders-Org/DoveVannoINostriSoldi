import type { ReactNode } from "react";

// Le definizioni sono condivise da studio e archivio: una sola fonte per le parole usate nelle due pagine.
const VOCI: { termine: string; definizione: ReactNode }[] = [
  {
    termine: "Delibera",
    definizione:
      "La decisione scritta con cui una Sezione della Corte dei conti chiude l'esame dei conti di un ente: dice che cosa ha verificato, che cosa ha trovato e che cosa l'ente deve fare. Non è una sentenza: non accerta responsabilità personali e non quantifica un danno.",
  },
  {
    termine: "Sezione regionale di controllo",
    definizione:
      "L'ufficio della Corte dei conti che in ogni regione esamina bilanci e rendiconti di Comuni, Province ed enti sanitari. Trento e Bolzano hanno una Sezione ciascuna.",
  },
  {
    termine: "PRSE",
    definizione:
      "Sigla della banca dati della Corte per le pronunce sui bilanci e sui rendiconti degli enti locali (Comuni, Province, Città metropolitane).",
  },
  {
    termine: "PRSP",
    definizione:
      "«Pronunce specifiche» sugli stessi enti locali. Ogni Sezione sceglie tra PRSE e PRSP con criteri propri: le due sigle non indicano due tipi di problema.",
  },
  {
    termine: "PRSS",
    definizione: "Sigla per le pronunce sugli enti del servizio sanitario: ASL, aziende ospedaliere, istituti di ricerca.",
  },
  {
    termine: "Delibera primaria e allegato",
    definizione:
      "La primaria è l'atto principale. Gli allegati sono documenti pubblicati insieme a una delibera: nei conteggi usiamo solo le primarie.",
  },
  {
    termine: "Dispositivo (P.Q.M.)",
    definizione:
      "La parte finale della delibera, introdotta dalla formula «per questi motivi»: contiene la decisione vera e propria.",
  },
  {
    termine: "Piano di riequilibrio",
    definizione:
      "Detto anche predissesto: il piano pluriennale con cui un ente in grave squilibrio si impegna a risanare i conti. La Corte lo approva o lo respinge.",
  },
  {
    termine: "Dissesto",
    definizione:
      "La condizione dell'ente che non riesce più a garantire i servizi indispensabili o a pagare i propri debiti. Se il piano di riequilibrio viene respinto, l'ente deve dichiararlo.",
  },
  {
    termine: "Blocco della spesa",
    definizione:
      "Se l'ente non corregge le irregolarità accertate, la Corte può vietare i programmi di spesa senza copertura (art. 148-bis del Testo unico degli enti locali).",
  },
  {
    termine: "Livello di esito",
    definizione:
      "Una scala da 0 a 5 che abbiamo ricavato dal dispositivo: 1 presa d'atto, 2 richiamo o richiesta di documenti, 3 dati non inviati o in ritardo, 4 irregolarità con misure correttive, 5 piano respinto, dissesto o blocco della spesa. Non è una classificazione della Corte.",
  },
];

export function CorteGlossario({ className }: { className?: string }) {
  return (
    <dl className={className}>
      {VOCI.map((voce) => (
        <div key={voce.termine}>
          <dt>{voce.termine}</dt>
          <dd>{voce.definizione}</dd>
        </div>
      ))}
    </dl>
  );
}
