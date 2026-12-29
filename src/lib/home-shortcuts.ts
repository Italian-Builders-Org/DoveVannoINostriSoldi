import type { IconName } from "@/components/icons";

/**
 * Scorciatoie della home: le pagine più richieste, a un clic. Mai i simulatori,
 * né le pagine che si aprono solo da un'altra (NAV_INNER_PAGES).
 */
export type HomeShortcut = Readonly<{ href: string; title: string; text: string; icon: IconName }>;

export const HOME_SHORTCUTS: readonly HomeShortcut[] = [
  { href: "/controlli", title: "Cosa controllare", text: "Segnali e relazioni ufficiali da approfondire", icon: "checks" },
  { href: "/appalti", title: "Appalti pubblici", text: "Gare, affidamenti diretti e chi li vince", icon: "receipt" },
  { href: "/comuni", title: "Il tuo Comune", text: "Quanto incassa, quanto spende e per che cosa", icon: "building" },
  { href: "/spese/sanita", title: "Sanità", text: "Spesa, liste d’attesa e ospedali", icon: "plus" },
  { href: "/stato", title: "Spese dello Stato", text: "Che cosa pagano i ministeri", icon: "institutions" },
  { href: "/palazzo-chigi", title: "Palazzo Chigi", text: "I conti della Presidenza del Consiglio", icon: "flag" },
  { href: "/pnrr", title: "Progetti PNRR", text: "Dove sono e quanto è stato pagato", icon: "projects" },
  { href: "/incarichi", title: "Incarichi e consulenze", text: "A chi li affida la pubblica amministrazione", icon: "society" },
];
