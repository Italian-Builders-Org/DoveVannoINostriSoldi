import { publicPageMetadata } from "@/lib/page-metadata";
import { AssistantChat } from "@/components/assistant-chat";

export const metadata = publicPageMetadata({
  path: "/assistente",
  title: "Assistente sui dati pubblici",
  description: "Conversa sui dati pubblici con la tua API key personale. Fonti, periodi e limiti, con dettatura locale nei browser compatibili.",
  // Home-page questions arrive as ?q=: one canonical URL for every prefilled variant.
  alternates: { canonical: "/assistente" },
});

export default function AssistantPage() {
  return <AssistantChat />;
}
