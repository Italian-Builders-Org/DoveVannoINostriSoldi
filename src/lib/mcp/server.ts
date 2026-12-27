import { McpServer, type McpRequestContext } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { APP_VERSION } from "@/lib/app-version";
import { datasetCatalog, resolveDatasetQuery } from "@/lib/mcp/catalog";
import { mcpQuerySchema as querySchema } from "@/lib/mcp/query-schema";
import { queryPublicDataset } from "@/lib/mcp/datasets";
import {
  MOBILITA_ROMA_BUS_LIVE_UI_URI,
  MOBILITY_LIVE_TOOLS_URI,
  mobilityLiveToolsCatalog,
} from "@/lib/mcp/mobility-live-catalog";
import {
  mobilitaRomaBusLiveInputSchema,
  mobilitaRomaBusLiveOutputSchema,
  queryMobilitaRomaBusLive,
} from "@/lib/mcp/mobilita-roma-bus-live";
import {
  MOBILITA_ROMA_MCP_APP_CSP,
  mobilitaRomaBusLiveAppHtml,
} from "@/lib/mcp/mobilita-roma-mcp-app";
import { relatedMcpServices } from "@/lib/mcp/related-services";

export const MAX_MCP_TOOL_RESPONSE_BYTES = 750_000;
const MCP_WIRE_OVERHEAD_RESERVE_BYTES = 1_024;
const noAuthSecuritySchemes = [{ type: "noauth" }] as const;

const listDatasetsOutputSchema = z.object({
  datasets: z.array(z.unknown()),
  mobilityLiveTools: z.array(z.unknown()),
  relatedMcpServices: z.array(z.unknown()),
});

const queryDatasetOutputSchema = z.object({
  ok: z.boolean(),
  dataset: z.string(),
  query: z.unknown().optional(),
  data: z.unknown().optional(),
  error: z.string().optional(),
});

/**
 * Starter prompt della distribuzione (docs/MCP_DISTRIBUTION.md), esposti anche come
 * capability `prompts` MCP così che client e reviewer leggano la fonte unica invece
 * di copiare i testi dal documento. Le aggiunte future restano allineate a quella lista.
 */
export const dvnsStarterPrompts = [
  {
    name: "confronta_pagamenti_comuni",
    title: "Pagamenti pro capite dei Comuni",
    description: "Confronto dei pagamenti comunali disponibili con fonte, anno e limiti dichiarati.",
    message:
      "Confronta i pagamenti pro capite dei Comuni disponibili e mostrami fonte, anno e limiti.",
  },
  {
    name: "catalogo_territoriale",
    title: "Catalogo territoriale",
    description: "Panoramica dei dataset territoriali interrogabili, senza eseguire query.",
    message: "Quali dataset territoriali posso interrogare? Non eseguire ancora una query.",
  },
  {
    name: "irpef_netta_regionale",
    title: "Imposta netta dichiarata",
    description: "Imposta netta dichiarata 2024 per Regioni, distinta dal gettito totale.",
    message:
      "Mostrami l'imposta netta dichiarata 2024 per le Regioni, distinguendola dal gettito totale.",
  },
  {
    name: "consuntivo_statale_missione",
    title: "Consuntivo statale per missione",
    description: "Riepilogo dei pagamenti statali per missione sull'ultimo consuntivo disponibile.",
    message: "Riassumi i pagamenti statali per missione usando l'ultimo consuntivo disponibile.",
  },
  {
    name: "dati_calabria_limiti",
    title: "Calabria e limiti comparativi",
    description: "Dati disponibili per la Calabria e ciò che non è confrontabile con altre aree.",
    message: "Cerca i dati disponibili per la Calabria e dimmi che cosa non è confrontabile.",
  },
] as const;

const listDatasetsToolConfig = {
  title: "Elenca i dataset",
  description: "Elenca i dataset disponibili, i filtri ammessi, la freschezza e le cautele interpretative. L'elenco di ogni singolo gruppo di dati del sito è in query_dataset con dataset=dati_sito.",
  inputSchema: z.object({}).strict(),
  outputSchema: listDatasetsOutputSchema,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  _meta: { securitySchemes: noAuthSecuritySchemes },
};

const queryDatasetToolConfig = {
  title: "Interroga un dataset",
  description: "Interroga un dataset del portale. Usa prima list_datasets per conoscere filtri e limiti. dataset=dati_sito elenca e legge tutti i dati pubblicati, compresi gli ultimi aggiunti. Le fonti live possono essere temporaneamente indisponibili.",
  inputSchema: querySchema,
  outputSchema: queryDatasetOutputSchema,
  // Alcuni adapter interrogano fonti pubbliche live: l'accesso a internet è
  // indipendente dall'assenza di scritture o effetti distruttivi.
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  _meta: { securitySchemes: noAuthSecuritySchemes },
};

const mobilitaRomaBusLiveToolConfig = {
  title: "Bus Roma live (ATAC)",
  description:
    "Posizioni live degli autobus ATAC e Roma TPL a Roma. Opzionale filtro linea e limite risultati. Dato live, non storico.",
  inputSchema: mobilitaRomaBusLiveInputSchema,
  outputSchema: mobilitaRomaBusLiveOutputSchema,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  _meta: {
    securitySchemes: noAuthSecuritySchemes,
    ui: {
      resourceUri: MOBILITA_ROMA_BUS_LIVE_UI_URI,
      visibility: ["model", "app"],
    },
  },
};

type PublicToolConfig =
  | typeof listDatasetsToolConfig
  | typeof queryDatasetToolConfig
  | typeof mobilitaRomaBusLiveToolConfig;

export function measureMcpToolWireBytes(value: unknown): number {
  const text = JSON.stringify(value);
  const result = {
    content: [{ type: "text" as const, text }],
    structuredContent: value as Record<string, unknown>,
  };
  return new TextEncoder().encode(JSON.stringify({ jsonrpc: "2.0", id: 0, result })).byteLength;
}

function publicToolDescriptor(name: string, config: PublicToolConfig) {
  return {
    name,
    title: config.title,
    description: config.description,
    inputSchema: z.toJSONSchema(config.inputSchema),
    outputSchema: z.toJSONSchema(config.outputSchema),
    annotations: config.annotations,
    securitySchemes: noAuthSecuritySchemes,
    _meta: config._meta,
  };
}

function toolResult(value: unknown) {
  const text = JSON.stringify(value);
  const result = {
    content: [{ type: "text" as const, text }],
    structuredContent: value as Record<string, unknown>,
  };
  const projectedWireResponse = JSON.stringify({ jsonrpc: "2.0", id: 0, result });
  if (new TextEncoder().encode(projectedWireResponse).byteLength > MAX_MCP_TOOL_RESPONSE_BYTES - MCP_WIRE_OVERHEAD_RESERVE_BYTES) {
    return {
      isError: true,
      content: [{ type: "text" as const, text: "La risposta supera il limite di dimensione MCP." }],
    };
  }
  return result;
}

export function createDvnsMcpServer(factoryContext?: McpRequestContext) {
  const server = new McpServer({
    name: "dove-vanno-i-nostri-soldi",
    title: "DoveVannoINostriSoldi",
    version: APP_VERSION,
    websiteUrl: "https://www.dovevannoinostrisoldi.com",
    description:
      "Accesso read-only a dati pubblici italiani verificati, con fonti, periodi, copertura e caveat espliciti.",
    icons: [
      {
        src: "https://www.dovevannoinostrisoldi.com/brand/icon-192.png",
        mimeType: "image/png",
        sizes: ["192x192"],
      },
      {
        src: "https://www.dovevannoinostrisoldi.com/brand/icon-512.png",
        mimeType: "image/png",
        sizes: ["512x512"],
      },
      {
        src: "https://www.dovevannoinostrisoldi.com/brand/icon-1024.png",
        mimeType: "image/png",
        sizes: ["1024x1024"],
      },
    ],
  }, {
    instructions:
      "Usa list_datasets prima di query_dataset. Se nessun dataset risponde alla domanda, cerca in dati_sito: con query trova il codice, con code legge i dati; contiene ogni gruppo di dati pubblicato sul sito, compresi i più recenti. Mantieni unità, periodo, provenienza e caveat nelle risposte. I servizi MCP correlati sono esterni e non vengono proxyati da DVNS.",
  });

  server.registerResource(
    "dataset-catalog",
    "dvns://datasets",
    {
      title: "Catalogo dei dataset pubblici",
      description: "Dataset interrogabili, filtri, fonti e avvertenze semantiche.",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [{
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify(datasetCatalog),
      }],
    }),
  );

  server.registerResource(
    "mobility-live-tools",
    MOBILITY_LIVE_TOOLS_URI,
    {
      title: "Tool mobilità live (MCP)",
      description: "Feed GTFS-RT esposti come tool MCP con eventuale MCP App associata.",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [{
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify(mobilityLiveToolsCatalog),
      }],
    }),
  );

  server.registerResource(
    "mobilita-roma-bus-live-map",
    MOBILITA_ROMA_BUS_LIVE_UI_URI,
    {
      title: "Mappa bus Roma live",
      description: "Vista MCP App con MapLibre e tile OpenFreeMap per le posizioni restituite da mobilita_roma_bus_live.",
      mimeType: "text/html;profile=mcp-app",
    },
    async (uri) => ({
      contents: [{
        uri: uri.href,
        mimeType: "text/html;profile=mcp-app",
        text: mobilitaRomaBusLiveAppHtml(),
        _meta: {
          ui: {
            csp: MOBILITA_ROMA_MCP_APP_CSP,
          },
        },
      }],
    }),
  );

  server.registerResource(
    "related-mcp-services",
    "dvns://related-mcp-services",
    {
      title: "Servizi MCP pubblici complementari",
      description:
        "Endpoint MCP esterni utili per domini non duplicati dal portale, con proprietà e limiti espliciti.",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(relatedMcpServices),
        },
      ],
    }),
  );

  // I prompt starter sono parte del materiale di submission: la lista MCP replica
  // esattamente docs/MCP_DISTRIBUTION.md, che resta la fonte autoritativa.
  // Nessun argomento: argsSchema resta assente così prompts/get accetta anche i
  // client che, come previsto dallo standard, omettono del tutto `arguments`.
  for (const spec of dvnsStarterPrompts) {
    server.registerPrompt(
      spec.name,
      { title: spec.title, description: spec.description },
      () => ({
        messages: [{ role: "user" as const, content: { type: "text" as const, text: spec.message } }],
      }),
    );
  }

  server.registerTool(
    "list_datasets",
    listDatasetsToolConfig,
    async () => toolResult({
      datasets: datasetCatalog,
      mobilityLiveTools: mobilityLiveToolsCatalog,
      relatedMcpServices,
    }),
  );

  server.registerTool(
    "query_dataset",
    queryDatasetToolConfig,
    async (input, context) => {
      try {
        const requestSignal = factoryContext?.requestInfo?.signal;
        const signal = requestSignal
          ? AbortSignal.any([requestSignal, context.mcpReq.signal])
          : context.mcpReq.signal;
        const data = await queryPublicDataset(resolveDatasetQuery(input), { signal });
        return toolResult({ ok: true, dataset: input.dataset, query: input, data });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Errore sconosciuto";
        return {
          isError: true,
          content: [{ type: "text", text: message }],
          structuredContent: { ok: false, dataset: input.dataset, error: message },
        };
      }
    },
  );

  server.registerTool(
    "mobilita_roma_bus_live",
    mobilitaRomaBusLiveToolConfig,
    async (input, context) => {
      const requestSignal = factoryContext?.requestInfo?.signal;
      const signal = requestSignal
        ? AbortSignal.any([requestSignal, context.mcpReq.signal])
        : context.mcpReq.signal;
      const data = await queryMobilitaRomaBusLive(input, { signal });
      if (!data.ok) {
        return {
          isError: true,
          content: [{ type: "text", text: data.error ?? "Feed mobilità non disponibile." }],
          structuredContent: data,
        };
      }
      return toolResult(data);
    },
  );

  // @modelcontextprotocol/server@2 serializes only its core Tool fields. ChatGPT
  // requires the canonical per-tool securitySchemes field as well as its _meta
  // compatibility mirror, so replace only tools/list with descriptors derived
  // from the exact schemas and metadata registered above.
  server.server.setRequestHandler(
    "tools/list",
    { params: z.object({}).passthrough() },
    () => ({
      tools: [
        publicToolDescriptor("list_datasets", listDatasetsToolConfig),
        publicToolDescriptor("query_dataset", queryDatasetToolConfig),
        publicToolDescriptor("mobilita_roma_bus_live", mobilitaRomaBusLiveToolConfig),
      ],
    }),
  );

  return server;
}
