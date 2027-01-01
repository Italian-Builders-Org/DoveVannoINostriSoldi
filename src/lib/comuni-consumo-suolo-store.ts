import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { assertConsumoSuolo } from "@/lib/comuni-consumo-suolo-contract";
import { createReceiptDocumentStore } from "@/lib/receipt-document-store";

export const loadConsumoSuolo = createReceiptDocumentStore({
  name: "comuni-consumo-suolo",
  payloadPath: "src/data/generated/comuni-consumo-suolo.json",
  readReceipt: () => readFile(join(process.cwd(), "src/data/generated/comuni-consumo-suolo.receipt.json"), "utf8"),
  readPayload: () => readFile(join(process.cwd(), "src/data/generated/comuni-consumo-suolo.json")),
  parse: assertConsumoSuolo,
});
