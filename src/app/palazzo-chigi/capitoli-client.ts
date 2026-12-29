import { useFile } from "@/components/dossier/usa-file";
import type { Capitoli } from "@/lib/palazzo-chigi";

export const useCapitoli = (serve: boolean) => useFile<Capitoli>("/api/palazzo-chigi/capitoli", serve);
