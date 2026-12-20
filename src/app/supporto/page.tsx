import { publicPageMetadata } from "@/lib/page-metadata";
import { ReportProblemButton } from "@/components/report-problem/report-problem-button";
import { PUBLIC_MCP_ENDPOINT, REPO_URL } from "@/lib/site";
import styles from "@/components/guide-layout.module.css";

export const metadata = publicPageMetadata({
  path: "/supporto",
  title: "Supporto",
  description: "Assistenza per il sito e per il server MCP di DoveVannoINostriSoldi.",
});

export default function SupportPage() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <h1>Supporto</h1>
      </div>

      <div className={styles.body}>
        <section className="panel">
          <h2>Problemi e richieste tecniche</h2>
          <ReportProblemButton variant="inline" />
          <p>
            Il modulo crea una <a href={`${REPO_URL}/issues`}>issue pubblica su GitHub</a>. Evita dati personali,
            credenziali e informazioni riservate. Per una vulnerabilità non ancora corretta usa il{" "}
            <a href={`${REPO_URL}/security/advisories/new`}>report privato GitHub</a>.
          </p>
          <details>
            <summary>Come preparare la segnalazione</summary>
            <p>
              Indica tipo di problema, risultato osservato e risultato atteso. I passaggi per riprodurlo
              sono obbligatori per bug, dati contestati e problemi di accessibilità. Per una nuova
              funzionalità puoi lasciarli vuoti.
            </p>
            <p>
              Per contestare un dato indica il link della fonte ufficiale con cui lo confronti. Un
              valore diverso da quello atteso non dimostra da solo spreco, frode o responsabilità.
            </p>
            <p>
              Il modulo allega pagina, data e ora, dimensione della finestra e versione del browser.
              Dopo l&apos;invio ricevi il link alla segnalazione. Se l&apos;invio automatico non è disponibile,
              puoi completarlo su GitHub con il testo precompilato.
            </p>
            <p>
              Puoi anche aprire direttamente una <a href={`${REPO_URL}/issues`}>issue su GitHub</a>.
              Includi la pagina o l&apos;endpoint, la data, i passaggi e i risultati attesi e osservati.
            </p>
          </details>
        </section>

        <section className="panel">
          <h2>Contatto privato e privacy</h2>
          <p>
            Per assistenza riservata e richieste relative ai tuoi diritti privacy scrivi a{" "}
            <a href="mailto:gagliardidomenico46@gmail.com">gagliardidomenico46@gmail.com</a>.
            Le issue GitHub sono pubbliche: non usarle per dati personali o segnalazioni riservate.
            Invia soltanto le informazioni necessarie, senza password o altre credenziali.
            Consulta l&apos;<a href="/privacy">informativa privacy</a>.
            Puoi presentare reclamo al{" "}
            <a href="https://www.garanteprivacy.it/" target="_blank" rel="noreferrer">
              Garante per la protezione dei dati personali
            </a>.
          </p>
        </section>

        <section className="panel">
          <h2>Collegare il server MCP</h2>
          <p>
            Usa l&apos;endpoint <code>{PUBLIC_MCP_ENDPOINT}</code> come server
            Streamable HTTP remoto. Non richiede autenticazione e offre soltanto tool read-only.
            Consulta la <a href="/mcp">pagina MCP</a> per catalogo e limiti prima di aprire una
            segnalazione.
          </p>
        </section>
      </div>
    </main>
  );
}
