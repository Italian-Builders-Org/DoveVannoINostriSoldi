import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { createReceiptDocumentStore } from "@/lib/receipt-document-store";
import { assertTribunali } from "@/lib/tribunali-contract";

export const loadTribunali = createReceiptDocumentStore({
  name: "tribunali",
  payloadPath: "src/data/generated/tribunali.json",
  readReceipt: () => readFile(join(process.cwd(), "src/data/generated/tribunali.receipt.json"), "utf8"),
  readPayload: () => readFile(join(process.cwd(), "src/data/generated/tribunali.json")),
  parse: assertTribunali,
});
