import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { assertAppaltiSenzaGara } from "@/lib/appalti-senza-gara-contract";
import { createReceiptDocumentStore } from "@/lib/receipt-document-store";

export const loadAppaltiSenzaGara = createReceiptDocumentStore({
  name: "appalti-senza-gara",
  payloadPath: "src/data/generated/appalti-senza-gara.json",
  readReceipt: () => readFile(join(process.cwd(), "src/data/generated/appalti-senza-gara.receipt.json"), "utf8"),
  readPayload: () => readFile(join(process.cwd(), "src/data/generated/appalti-senza-gara.json")),
  parse: assertAppaltiSenzaGara,
});
