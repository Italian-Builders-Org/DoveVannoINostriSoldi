import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { assertEntiDebito } from "@/lib/enti-debito-contract";
import { createReceiptDocumentStore } from "@/lib/receipt-document-store";

export const loadEntiDebito = createReceiptDocumentStore({
  name: "enti-debito",
  payloadPath: "src/data/generated/enti-debito.json",
  readReceipt: () => readFile(join(process.cwd(), "src/data/generated/enti-debito.receipt.json"), "utf8"),
  readPayload: () => readFile(join(process.cwd(), "src/data/generated/enti-debito.json")),
  parse: assertEntiDebito,
});
