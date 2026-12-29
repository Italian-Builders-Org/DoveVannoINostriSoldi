import raw from "../data/generated/bilancio-stato.json" with { type: "json" };

import { assertBilancioStato } from "@/lib/bilancio-stato";

/** The committed, verified snapshot. Server only: Client Components get slices as props. */
export const BILANCIO_STATO = assertBilancioStato(raw);
