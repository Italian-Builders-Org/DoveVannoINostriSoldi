import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { createReceiptDocumentStore } from "@/lib/receipt-document-store";
import { assertBilancioUe } from "@/lib/unione-europea-contract";

export const loadBilancioUe = createReceiptDocumentStore({
  name: "bilancio-ue",
  payloadPath: "src/data/generated/bilancio-ue.json",
  readReceipt: () => readFile(join(process.cwd(), "src/data/generated/bilancio-ue.receipt.json"), "utf8"),
  readPayload: () => readFile(join(process.cwd(), "src/data/generated/bilancio-ue.json")),
  parse: assertBilancioUe,
});
