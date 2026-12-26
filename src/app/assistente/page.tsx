import { publicPageMetadata } from "@/lib/page-metadata";
import { AssistantChat } from "@/components/assistant-chat";

export const metadata = publicPageMetadata({
  path: "/assistente",
  title: "Assistente sui dati pubblici",
  description: "Fai una domanda sui soldi pubblici e ricevi una risposta con cifre, periodo e fonti ufficiali. Domande gratuite ogni giorno, senza registrazione.",
  // Home-page questions arrive as ?q=: one canonical URL for every prefilled variant.
  alternates: { canonical: "/assistente" },
});

export default function AssistantPage() {
  return <AssistantChat />;
}
