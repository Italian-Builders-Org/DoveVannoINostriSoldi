import { join } from "node:path";
import { z } from "zod";
import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";
import type {
  CameraAct,
  CameraAttiVotiSnapshot,
  CameraFinalVote,
} from "@/lib/data/camera-atti-voti-contract";
import type {
  SenatoAct,
  SenatoActPhase,
  SenatoAttiVotiSnapshot,
  SenatoFinalVote,
} from "@/lib/data/senato-atti-voti-contract";
import {
  parsePoliticiCameraSnapshot,
  type PoliticiCameraSnapshot,
} from "@/lib/data/politici-camera-contract";
import {
  parsePoliticiSenatoSnapshot,
  type PoliticiSenatoSnapshot,
} from "@/lib/data/politici-senato-contract";
import {
  findRepublicPerson,
  getRepubblicaGraph,
  type RepublicActVote,
} from "@/lib/politici-repubblica";
import {
  addRepublicVoteState,
  emptyRepublicVoteStateCounts,
  REPUBLIC_VOTE_STATE_META,
  type RepublicVoteStateCounts,
} from "@/lib/politici-vote-states";
import {
  VOTE_THEMES,
  type VoteThemeDefinition,
} from "@/lib/politici-voti-tema-catalog";

export { VOTE_THEMES, type VoteThemeDefinition } from "@/lib/politici-voti-tema-catalog";

const IT_COLLATOR = new Intl.Collator("it");
const IT_BASE_COLLATOR = new Intl.Collator("it", { sensitivity: "base" });

// --------------------------------------------------------------------------- //
// Fast strict fail-closed validators for Camera and Senato final-vote snapshots
// (enforces every schema, strict-key, and superRefine invariant without Zod
// per-key closure overhead over ~200k nominal vote entries).
// --------------------------------------------------------------------------- //

const RE_ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;
const RE_ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u;
const RE_SHA256 = /^[0-9a-f]{64}$/u;
const RE_DIGITS = /^\d+$/u;
const RE_CAM_ACT_ID = /^ac19_\d+(?:-[A-Za-z]+)?$/u;
const RE_CAM_ACT_NUM = /^\d+(?:-[A-Za-z]+)?$/u;
const RE_CAM_VOTE_ID = /^vs19_\d+_\d+$/u;
const RE_CAM_SESSION_ID = /^s19_\d+$/u;
const RE_CAM_GOV_ID = /^g\d+$/u;
const RE_SEN_ACT_ID = /^ddl-\d+$/u;
const RE_SEN_ACT_NUM = /^S\.\d+(?:[-/][0-9A-Za-z]+)*$/u;
const RE_SEN_FASE = /^[SC]\.\d+(?:[-/][0-9A-Za-z]+)*$/u;
const RE_SEN_VOTE_ID = /^19-\d+-\d+$/u;
const RE_SEN_SESSION_ID = /^19-\d+$/u;

const CAM_NATURES = new Set([
  "proposta_legge_ordinaria",
  "proposta_legge_costituzionale",
  "disegno_legge_ordinario",
  "disegno_legge_costituzionale",
]);
const SEN_NATURES = new Set([
  "ordinaria",
  "costituzionale",
  "di conversione di decreto-legge",
  "di approvazione di bilancio",
]);

function vFail(msg: string): never {
  throw new Error(msg);
}

function vObj(value: unknown, expectedKeys: readonly string[], label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) vFail(`${label}: oggetto atteso`);
  const rec = value as Record<string, unknown>;
  let count = 0;
  for (const k in rec) {
    if (Object.hasOwn(rec, k)) count += 1;
  }
  if (count !== expectedKeys.length) vFail(`${label}: chiavi inattese`);
  for (let i = 0; i < expectedKeys.length; i += 1) {
    if (!Object.hasOwn(rec, expectedKeys[i]!)) vFail(`${label}: chiave mancante ${expectedKeys[i]}`);
  }
  return rec;
}

function vRec(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) vFail(`${label}: oggetto atteso`);
  return value as Record<string, unknown>;
}

function vStr(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length === 0) vFail(`${label}: stringa non vuota attesa`);
  return value;
}

function vRegex(value: unknown, re: RegExp, label: string): string {
  if (typeof value !== "string" || !re.test(value)) vFail(`${label}: formato non valido`);
  return value;
}

function vUrl(value: unknown, label: string): string {
  if (typeof value !== "string" || !URL.canParse(value)) vFail(`${label}: URL non valido`);
  return value;
}

function vInt(value: unknown, min: number, label: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < min) vFail(`${label}: intero >= ${min} atteso`);
  return value as number;
}

function vBool(value: unknown, label: string): boolean {
  if (typeof value !== "boolean") vFail(`${label}: booleano atteso`);
  return value;
}

function vIsDigits(s: string): boolean {
  if (s.length === 0) return false;
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

function vIsIsoDate(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length !== 10 || value.charCodeAt(4) !== 45 || value.charCodeAt(7) !== 45) {
    vFail(`${label}: formato non valido`);
  }
  const s = value;
  for (let i = 0; i < 10; i += 1) {
    if (i === 4 || i === 7) continue;
    const c = s.charCodeAt(i);
    if (c < 48 || c > 57) vFail(`${label}: formato non valido`);
  }
  return s;
}

function vIsCamDeputyId(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length < 5 || value.charCodeAt(0) !== 100 || !value.endsWith("_19")) {
    vFail(`${label}: formato non valido`);
  }
  for (let i = 1; i < value.length - 3; i += 1) {
    const c = value.charCodeAt(i);
    if (c < 48 || c > 57) vFail(`${label}: formato non valido`);
  }
  return value;
}

function vDigitsStr(value: unknown, label: string): string {
  if (typeof value !== "string" || !vIsDigits(value)) vFail(`${label}: formato non valido`);
  return value;
}

function vFastHttpUrl(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length < 10) vFail(`${label}: URL non valido`);
  if ((value.startsWith("https://") || value.startsWith("http://")) && !value.includes(" ") && !value.includes("\n") && !value.includes("\t")) {
    const slash = value.indexOf("/", 8);
    const hostEnd = slash === -1 ? value.length : slash;
    if (hostEnd > 8 && value.indexOf(".", 8) > 8 && value.indexOf(".", 8) < hostEnd) return value;
  }
  return vUrl(value, label);
}

function vPagedResponse(value: unknown, label: string): void {
  const r = vObj(value, ["pages", "rows", "bytes", "sha256"], label);
  vInt(r.pages, 1, `${label}.pages`);
  vInt(r.rows, 1, `${label}.rows`);
  vInt(r.bytes, 1, `${label}.bytes`);
  vRegex(r.sha256, RE_SHA256, `${label}.sha256`);
}

function vOutcomeClasses(value: unknown, label: string): void {
  if (!Array.isArray(value) || value.length < 1) vFail(`${label}: elenco non vuoto atteso`);
  for (let i = 0; i < value.length; i += 1) {
    const c = vObj(value[i], ["id", "label", "officialStates"], `${label}[${i}]`);
    vStr(c.id, `${label}[${i}].id`);
    vStr(c.label, `${label}[${i}].label`);
    if (!Array.isArray(c.officialStates) || c.officialStates.length < 1) vFail(`${label}[${i}].officialStates`);
    for (let j = 0; j < c.officialStates.length; j += 1) vStr(c.officialStates[j], `${label}[${i}].officialStates`);
  }
}

function vPositiveIntRecord(value: unknown, label: string): Record<string, number> {
  const r = vRec(value, label);
  for (const k in r) {
    if (Object.hasOwn(r, k)) vInt(r[k], 1, `${label}.${k}`);
  }
  return r as Record<string, number>;
}

const CAM_ROOT_KEYS = [
  "schemaVersion", "chamber", "legislature", "period", "soldi",
  "provenance", "outcomeClasses", "coverage", "acts", "finalVotes", "caveats",
] as const;
const CAM_ACT_KEYS = [
  "id", "number", "baseNumber", "uri", "natureId", "title", "presentedDate",
  "initiative", "proposer", "responsibleGovernment", "coSignerIds", "iter",
  "currentState", "outcomeClass", "finalVoteIds", "officialPage",
] as const;
const CAM_VOTE_KEYS = [
  "id", "uri", "actId", "label", "sessionId", "date", "favorevoli", "contrari",
  "astenuti", "presenti", "votanti", "maggioranza", "approved", "confidenceVote",
  "secret", "votes",
] as const;

function parseCameraAttiVotiFast(raw: unknown): CameraAttiVotiSnapshot {
  const root = vObj(raw, CAM_ROOT_KEYS, "camera-atti-voti");
  if (root.schemaVersion !== 2 || root.chamber !== "camera") vFail("camera-atti-voti: header");
  const leg = vObj(root.legislature, ["number", "id", "label", "uri", "startDate"], "legislature");
  if (leg.number !== 19 || leg.id !== "repubblica_19") vFail("legislature");
  vStr(leg.label, "legislature.label");
  vUrl(leg.uri, "legislature.uri");
  vRegex(leg.startDate, RE_ISO_DATE, "legislature.startDate");
  const period = vObj(root.period, ["kind", "startDate", "observedDate", "label"], "period");
  if (period.kind !== "legislature-to-date") vFail("period.kind");
  vRegex(period.startDate, RE_ISO_DATE, "period.startDate");
  vRegex(period.observedDate, RE_ISO_DATE, "period.observedDate");
  vStr(period.label, "period.label");
  const soldi = vObj(root.soldi, ["present", "note"], "soldi");
  if (soldi.present !== false) vFail("soldi.present");
  vStr(soldi.note, "soldi.note");
  const prov = vObj(root.provenance, [
    "kind", "owner", "title", "endpointUrl", "landingUrl", "license",
    "licenseUrl", "legislatureUri", "acquiredAt", "responses", "gap",
  ], "provenance");
  if (prov.kind !== "official-sparql") vFail("provenance.kind");
  vStr(prov.owner, "provenance.owner");
  vStr(prov.title, "provenance.title");
  vUrl(prov.endpointUrl, "provenance.endpointUrl");
  vUrl(prov.landingUrl, "provenance.landingUrl");
  vStr(prov.license, "provenance.license");
  vUrl(prov.licenseUrl, "provenance.licenseUrl");
  vUrl(prov.legislatureUri, "provenance.legislatureUri");
  vRegex(prov.acquiredAt, RE_ISO_DATETIME, "provenance.acquiredAt");
  vStr(prov.gap, "provenance.gap");
  const resp = vObj(prov.responses, ["acts", "coSigners", "iterStates", "finalVotes", "nominalVotes"], "provenance.responses");
  vPagedResponse(resp.acts, "responses.acts");
  vPagedResponse(resp.coSigners, "responses.coSigners");
  vPagedResponse(resp.iterStates, "responses.iterStates");
  vPagedResponse(resp.finalVotes, "responses.finalVotes");
  const nv = vObj(resp.nominalVotes, ["count", "rows", "bytes", "sha256"], "responses.nominalVotes");
  vInt(nv.count, 1, "nv.count");
  vInt(nv.rows, 1, "nv.rows");
  vInt(nv.bytes, 1, "nv.bytes");
  vRegex(nv.sha256, RE_SHA256, "nv.sha256");

  vOutcomeClasses(root.outcomeClasses, "outcomeClasses");
  const cov = vObj(root.coverage, [
    "acts", "actsByInitiative", "actsByNature", "signatures", "coSignersNotDeputyXix",
    "actsWithoutIterState", "finalVotes", "finalVotesObserved", "finalVotesExcluded",
    "nominalVotes", "secretFinalVotes", "deputiesAsFirstSigner", "deputiesAsCoSigner",
    "actsByOutcomeClass",
  ], "coverage");
  const covActs = vInt(cov.acts, 1, "coverage.acts");
  const covByInit = vObj(cov.actsByInitiative, ["parliamentary", "government"], "coverage.actsByInitiative");
  const covParl = vInt(covByInit.parliamentary, 0, "cov.parl");
  const covGov = vInt(covByInit.government, 0, "cov.gov");
  vPositiveIntRecord(cov.actsByNature, "coverage.actsByNature");
  vInt(cov.signatures, 0, "coverage.signatures");
  vInt(cov.coSignersNotDeputyXix, 0, "coverage.coSignersNotDeputyXix");
  vInt(cov.actsWithoutIterState, 0, "coverage.actsWithoutIterState");
  const covFinalVotes = vInt(cov.finalVotes, 0, "coverage.finalVotes");
  const covFinalVotesObs = vInt(cov.finalVotesObserved, 0, "coverage.finalVotesObserved");
  const covFinalVotesExcl = vInt(cov.finalVotesExcluded, 0, "coverage.finalVotesExcluded");
  vInt(cov.nominalVotes, 0, "coverage.nominalVotes");
  vInt(cov.secretFinalVotes, 0, "coverage.secretFinalVotes");
  vInt(cov.deputiesAsFirstSigner, 0, "coverage.deputiesAsFirstSigner");
  vInt(cov.deputiesAsCoSigner, 0, "coverage.deputiesAsCoSigner");
  vPositiveIntRecord(cov.actsByOutcomeClass, "coverage.actsByOutcomeClass");

  if (!Array.isArray(root.caveats) || root.caveats.length < 5) vFail("caveats");
  for (let i = 0; i < root.caveats.length; i += 1) vStr(root.caveats[i], "caveats");
  if (!Array.isArray(root.acts) || root.acts.length < 1) vFail("acts");
  if (!Array.isArray(root.finalVotes) || root.finalVotes.length < 1) vFail("finalVotes");
  if (covActs !== root.acts.length) vFail("coverage.acts");
  if (covFinalVotes !== root.finalVotes.length) vFail("coverage.finalVotes");
  if (covFinalVotesObs !== covFinalVotes + covFinalVotesExcl) vFail("coverage votazioni finali non riconciliata");

  const voteActById = new Map<string, string>();
  const finalVotes = root.finalVotes as CameraFinalVote[];
  for (let i = 0; i < finalVotes.length; i += 1) {
    const v = vObj(finalVotes[i], CAM_VOTE_KEYS, `finalVotes[${i}]`);
    const id = vRegex(v.id, RE_CAM_VOTE_ID, `finalVotes[${i}].id`);
    if (voteActById.has(id)) vFail("votazione duplicata");
    vUrl(v.uri, `finalVotes[${i}].uri`);
    const actId = vRegex(v.actId, RE_CAM_ACT_ID, `finalVotes[${i}].actId`);
    voteActById.set(id, actId);
    vStr(v.label, `finalVotes[${i}].label`);
    vRegex(v.sessionId, RE_CAM_SESSION_ID, `finalVotes[${i}].sessionId`);
    vRegex(v.date, RE_ISO_DATE, `finalVotes[${i}].date`);
    const fav = vInt(v.favorevoli, 0, "favorevoli");
    const con = vInt(v.contrari, 0, "contrari");
    const ast = vInt(v.astenuti, 0, "astenuti");
    const pres = vInt(v.presenti, 0, "presenti");
    const vot = vInt(v.votanti, 0, "votanti");
    const mag = vInt(v.maggioranza, 0, "maggioranza");
    const app = vBool(v.approved, "approved");
    vBool(v.confidenceVote, "confidenceVote");
    const sec = vBool(v.secret, "secret");
    const votesObj = vRec(v.votes, `finalVotes[${i}].votes`);
    let countF = 0;
    let countC = 0;
    let countA = 0;
    let hasV = false;
    for (const k in votesObj) {
      if (!Object.hasOwn(votesObj, k)) continue;
      if (!vIsDigits(k)) vFail(`finalVotes[${i}].votes.${k}: chiave non numerica`);
      const code = votesObj[k];
      if (code === "F") countF += 1;
      else if (code === "C") countC += 1;
      else if (code === "A") countA += 1;
      else if (code === "V") hasV = true;
      else if (code !== "N") vFail(`finalVotes[${i}].votes.${k}: codice voto non valido`);
    }
    if (countF !== fav || countC !== con || countA !== ast) vFail("conteggi nominali non riconciliati");
    if (fav + con !== vot) vFail("votanti != favorevoli+contrari");
    if (fav + con + ast !== pres) vFail("presenti != favorevoli+contrari+astenuti");
    if (app !== (fav > mag)) vFail("approvato incoerente");
    if (sec !== hasV) vFail("flag secret incoerente");
  }

  const actIds = new Set<string>();
  const linkedVoteIds = new Set<string>();
  let parlCount = 0;
  let govCount = 0;
  const acts = root.acts as CameraAct[];
  for (let i = 0; i < acts.length; i += 1) {
    const a = vObj(acts[i], CAM_ACT_KEYS, `acts[${i}]`);
    const id = vRegex(a.id, RE_CAM_ACT_ID, `acts[${i}].id`);
    if (actIds.has(id)) vFail("atto duplicato");
    actIds.add(id);
    vRegex(a.number, RE_CAM_ACT_NUM, `acts[${i}].number`);
    vInt(a.baseNumber, 1, `acts[${i}].baseNumber`);
    vFastHttpUrl(a.uri, `acts[${i}].uri`);
    if (typeof a.natureId !== "string" || !CAM_NATURES.has(a.natureId)) vFail(`acts[${i}].natureId`);
    vStr(a.title, `acts[${i}].title`);
    if (a.presentedDate !== null) vIsIsoDate(a.presentedDate, `acts[${i}].presentedDate`);
    const init = vObj(a.initiative, ["kind", "label"], `acts[${i}].initiative`);
    if (init.kind !== "parliamentary" && init.kind !== "government") vFail(`acts[${i}].initiative.kind`);
    vStr(init.label, `acts[${i}].initiative.label`);
    if (init.kind === "parliamentary") parlCount += 1;
    else govCount += 1;
    const prop = vRec(a.proposer, `acts[${i}].proposer`);
    let proposerDeputyId: string | null = null;
    if (prop.kind === "deputy") {
      vObj(prop, ["kind", "deputyId"], `acts[${i}].proposer`);
      proposerDeputyId = vIsCamDeputyId(prop.deputyId, `acts[${i}].proposer.deputyId`);
    } else if (prop.kind === "government") {
      vObj(prop, ["kind", "label"], `acts[${i}].proposer`);
      if (prop.label !== "Governo") vFail(`acts[${i}].proposer.label`);
    } else {
      vFail(`acts[${i}].proposer.kind`);
    }
    if (a.responsibleGovernment !== null) {
      const rg = vObj(a.responsibleGovernment, ["id", "label", "uri"], `acts[${i}].responsibleGovernment`);
      vRegex(rg.id, RE_CAM_GOV_ID, "rg.id");
      vStr(rg.label, "rg.label");
      vFastHttpUrl(rg.uri, "rg.uri");
    }
    if (
      (init.kind === "parliamentary" && (prop.kind !== "deputy" || a.responsibleGovernment !== null)) ||
      (init.kind === "government" && prop.kind !== "government")
    ) {
      vFail("iniziativa, proponente e Governo responsabile incoerenti");
    }
    if (!Array.isArray(a.coSignerIds)) vFail(`acts[${i}].coSignerIds`);
    if (a.coSignerIds.length > 0) {
      const seenCo = new Set<string>();
      for (let j = 0; j < a.coSignerIds.length; j += 1) {
        const cid = vIsCamDeputyId(a.coSignerIds[j], `acts[${i}].coSignerIds`);
        if (seenCo.has(cid) || (proposerDeputyId !== null && cid === proposerDeputyId)) {
          vFail("coSignerIds incoerenti");
        }
        seenCo.add(cid);
      }
    }
    if (!Array.isArray(a.iter)) vFail(`acts[${i}].iter`);
    for (let j = 0; j < a.iter.length; j += 1) {
      const it = vObj(a.iter[j], ["state", "date"], `acts[${i}].iter[${j}]`);
      vStr(it.state, "iter.state");
      vIsIsoDate(it.date, "iter.date");
    }
    if (a.currentState !== null) {
      const cs = vObj(a.currentState, ["state", "date"], `acts[${i}].currentState`);
      vStr(cs.state, "currentState.state");
      vIsIsoDate(cs.date, "currentState.date");
    }
    if (a.outcomeClass !== null) vStr(a.outcomeClass, `acts[${i}].outcomeClass`);
    if (!Array.isArray(a.finalVoteIds)) vFail(`acts[${i}].finalVoteIds`);
    for (let j = 0; j < a.finalVoteIds.length; j += 1) {
      const vid = vRegex(a.finalVoteIds[j], RE_CAM_VOTE_ID, `acts[${i}].finalVoteIds`);
      const targetAct = voteActById.get(vid);
      if (targetAct === undefined) vFail("finalVoteId irrisolto");
      if (targetAct !== id || linkedVoteIds.has(vid)) vFail("finalVoteId attribuito a un altro atto o ripetuto");
      linkedVoteIds.add(vid);
    }
    vFastHttpUrl(a.officialPage, `acts[${i}].officialPage`);
  }

  if (covParl !== parlCount || covGov !== govCount) vFail("coverage.actsByInitiative");
  for (let i = 0; i < finalVotes.length; i += 1) {
    const v = finalVotes[i]!;
    if (!actIds.has(v.actId)) vFail("actId irrisolto");
    if (!linkedVoteIds.has(v.id)) vFail("votazione non referenziata da alcun atto");
  }
  return raw as CameraAttiVotiSnapshot;
}

const SEN_ROOT_KEYS = [
  "schemaVersion", "chamber", "legislature", "period", "soldi",
  "provenance", "outcomeClasses", "coverage", "acts", "finalVotes", "caveats",
] as const;
const SEN_PHASE_KEYS = [
  "ddlUri", "idFase", "fase", "ramo", "progressivo", "kind",
  "presentedDate", "state", "stateDate",
] as const;
const SEN_ACT_KEYS = [
  "id", "idDdl", "number", "natureId", "title", "presentedDate", "phases",
  "currentPhase", "outcomeClass", "initiativeKind", "formalProposers",
  "governmentLabels", "firstSignerId", "coSignerIds", "finalVoteIds", "officialPage",
] as const;
const SEN_VOTE_KEYS = [
  "id", "uri", "label", "esito", "favorevoli", "contrari", "astenuti",
  "presenti", "votanti", "maggioranza", "voteType", "sessionId", "sessionUri",
  "date", "approved", "secret", "votes",
] as const;

function vSenatoPhase(value: unknown, label: string): SenatoActPhase {
  const p = vObj(value, SEN_PHASE_KEYS, label);
  vFastHttpUrl(p.ddlUri, `${label}.ddlUri`);
  vDigitsStr(p.idFase, `${label}.idFase`);
  vRegex(p.fase, RE_SEN_FASE, `${label}.fase`);
  if (p.ramo !== "S" && p.ramo !== "C") vFail(`${label}.ramo`);
  vInt(p.progressivo, 0, `${label}.progressivo`);
  if (p.kind !== "presentato" && p.kind !== "trasmesso") vFail(`${label}.kind`);
  vIsIsoDate(p.presentedDate, `${label}.presentedDate`);
  vStr(p.state, `${label}.state`);
  vIsIsoDate(p.stateDate, `${label}.stateDate`);
  return value as SenatoActPhase;
}

function sameSenatoPhase(a: SenatoActPhase, b: SenatoActPhase): boolean {
  return (
    a.ddlUri === b.ddlUri &&
    a.idFase === b.idFase &&
    a.fase === b.fase &&
    a.ramo === b.ramo &&
    a.progressivo === b.progressivo &&
    a.kind === b.kind &&
    a.presentedDate === b.presentedDate &&
    a.state === b.state &&
    a.stateDate === b.stateDate
  );
}

function parseSenatoAttiVotiFast(raw: unknown): SenatoAttiVotiSnapshot {
  const root = vObj(raw, SEN_ROOT_KEYS, "senato-atti-voti");
  if (root.schemaVersion !== 1 || root.chamber !== "senato") vFail("senato-atti-voti: header");
  const leg = vObj(root.legislature, ["number", "id", "label", "uri", "startDate"], "legislature");
  if (leg.number !== 19 || leg.id !== "19") vFail("legislature");
  vStr(leg.label, "legislature.label");
  vUrl(leg.uri, "legislature.uri");
  vRegex(leg.startDate, RE_ISO_DATE, "legislature.startDate");
  const period = vObj(root.period, ["kind", "startDate", "observedDate", "label"], "period");
  if (period.kind !== "legislature-to-date") vFail("period.kind");
  vRegex(period.startDate, RE_ISO_DATE, "period.startDate");
  vRegex(period.observedDate, RE_ISO_DATE, "period.observedDate");
  vStr(period.label, "period.label");
  const soldi = vObj(root.soldi, ["present", "note"], "soldi");
  if (soldi.present !== false) vFail("soldi.present");
  vStr(soldi.note, "soldi.note");
  const prov = vObj(root.provenance, [
    "kind", "owner", "title", "endpointUrl", "landingUrl", "license",
    "licenseUrl", "legislatureUri", "acquiredAt", "responses", "gap",
  ], "provenance");
  if (prov.kind !== "official-sparql") vFail("provenance.kind");
  vStr(prov.owner, "provenance.owner");
  vStr(prov.title, "provenance.title");
  vUrl(prov.endpointUrl, "provenance.endpointUrl");
  vUrl(prov.landingUrl, "provenance.landingUrl");
  vStr(prov.license, "provenance.license");
  vUrl(prov.licenseUrl, "provenance.licenseUrl");
  vUrl(prov.legislatureUri, "provenance.legislatureUri");
  vRegex(prov.acquiredAt, RE_ISO_DATETIME, "provenance.acquiredAt");
  vStr(prov.gap, "provenance.gap");
  const resp = vObj(prov.responses, [
    "phases", "signers", "governmentInitiatives", "finalVotes",
    "disegniXix", "sessions", "nominalVotes",
  ], "provenance.responses");
  vPagedResponse(resp.phases, "responses.phases");
  vPagedResponse(resp.signers, "responses.signers");
  vPagedResponse(resp.governmentInitiatives, "responses.governmentInitiatives");
  vPagedResponse(resp.finalVotes, "responses.finalVotes");
  vPagedResponse(resp.disegniXix, "responses.disegniXix");
  vPagedResponse(resp.sessions, "responses.sessions");
  const nv = vObj(resp.nominalVotes, ["count", "batches", "rows", "bytes", "sha256"], "responses.nominalVotes");
  vInt(nv.count, 1, "nv.count");
  vInt(nv.batches, 1, "nv.batches");
  vInt(nv.rows, 1, "nv.rows");
  vInt(nv.bytes, 1, "nv.bytes");
  vRegex(nv.sha256, RE_SHA256, "nv.sha256");

  vOutcomeClasses(root.outcomeClasses, "outcomeClasses");
  const cov = vObj(root.coverage, [
    "acts", "actsByNature", "actsByInitiative", "phases", "actsWithMultiplePhases",
    "signatures", "actsObservedWithInitiative", "actsExcludedOtherInitiative",
    "actsExcludedNoEligibleSenatePhase", "finalVotes", "finalVotesOnGovernmentActs",
    "finalVotesOnOtherActs", "nominalVotes", "secretFinalVotes",
    "senatorsAsFirstSigner", "senatorsAsCoSigner", "actsByOutcomeClass",
  ], "coverage");
  const covActs = vInt(cov.acts, 1, "coverage.acts");
  vPositiveIntRecord(cov.actsByNature, "coverage.actsByNature");
  const covByInit = vPositiveIntRecord(cov.actsByInitiative, "coverage.actsByInitiative");
  const covPhases = vInt(cov.phases, 1, "coverage.phases");
  vInt(cov.actsWithMultiplePhases, 0, "coverage.actsWithMultiplePhases");
  vInt(cov.signatures, 0, "coverage.signatures");
  const covObsInit = vInt(cov.actsObservedWithInitiative, 1, "coverage.actsObservedWithInitiative");
  const covExclOther = vInt(cov.actsExcludedOtherInitiative, 0, "coverage.actsExcludedOtherInitiative");
  const covExclNoSen = vInt(cov.actsExcludedNoEligibleSenatePhase, 0, "coverage.actsExcludedNoEligibleSenatePhase");
  const covFinalVotes = vInt(cov.finalVotes, 0, "coverage.finalVotes");
  const covFinalVotesGov = vInt(cov.finalVotesOnGovernmentActs, 0, "coverage.finalVotesOnGovernmentActs");
  vInt(cov.finalVotesOnOtherActs, 0, "coverage.finalVotesOnOtherActs");
  vInt(cov.nominalVotes, 0, "coverage.nominalVotes");
  vInt(cov.secretFinalVotes, 0, "coverage.secretFinalVotes");
  vInt(cov.senatorsAsFirstSigner, 0, "coverage.senatorsAsFirstSigner");
  vInt(cov.senatorsAsCoSigner, 0, "coverage.senatorsAsCoSigner");
  vPositiveIntRecord(cov.actsByOutcomeClass, "coverage.actsByOutcomeClass");

  if (!Array.isArray(root.caveats) || root.caveats.length < 6) vFail("caveats");
  for (let i = 0; i < root.caveats.length; i += 1) vStr(root.caveats[i], "caveats");
  if (!Array.isArray(root.acts) || root.acts.length < 1) vFail("acts");
  if (!Array.isArray(root.finalVotes) || root.finalVotes.length < 1) vFail("finalVotes");
  if (covActs !== root.acts.length) vFail("coverage.acts");
  if (covFinalVotes !== root.finalVotes.length) vFail("coverage.finalVotes");
  if (covObsInit !== root.acts.length + covExclOther + covExclNoSen) vFail("coverage.actsObservedWithInitiative");

  const voteIds = new Set<string>();
  const finalVotes = root.finalVotes as SenatoFinalVote[];
  for (let i = 0; i < finalVotes.length; i += 1) {
    const v = vObj(finalVotes[i], SEN_VOTE_KEYS, `finalVotes[${i}]`);
    const id = vRegex(v.id, RE_SEN_VOTE_ID, `finalVotes[${i}].id`);
    if (voteIds.has(id)) vFail("votazione duplicata");
    voteIds.add(id);
    vUrl(v.uri, `finalVotes[${i}].uri`);
    vStr(v.label, `finalVotes[${i}].label`);
    vStr(v.esito, `finalVotes[${i}].esito`);
    const fav = vInt(v.favorevoli, 0, "favorevoli");
    const con = vInt(v.contrari, 0, "contrari");
    const ast = vInt(v.astenuti, 0, "astenuti");
    const pres = vInt(v.presenti, 0, "presenti");
    const vot = vInt(v.votanti, 0, "votanti");
    const mag = vInt(v.maggioranza, 0, "maggioranza");
    vStr(v.voteType, `finalVotes[${i}].voteType`);
    const sessionId = vRegex(v.sessionId, RE_SEN_SESSION_ID, `finalVotes[${i}].sessionId`);
    if (!id.startsWith(`${sessionId}-`)) vFail("sessionId incoerente con id");
    vUrl(v.sessionUri, `finalVotes[${i}].sessionUri`);
    vRegex(v.date, RE_ISO_DATE, `finalVotes[${i}].date`);
    const app = vBool(v.approved, "approved");
    const sec = vBool(v.secret, "secret");
    const votesObj = vRec(v.votes, `finalVotes[${i}].votes`);
    let countF = 0;
    let countC = 0;
    let countA = 0;
    let totalKeys = 0;
    for (const k in votesObj) {
      if (!Object.hasOwn(votesObj, k)) continue;
      if (!vIsDigits(k)) vFail(`finalVotes[${i}].votes.${k}: chiave non numerica`);
      totalKeys += 1;
      const code = votesObj[k];
      if (code === "F") countF += 1;
      else if (code === "C") countC += 1;
      else if (code === "A") countA += 1;
      else if (code !== "P" && code !== "M") vFail(`finalVotes[${i}].votes.${k}: codice voto non valido`);
    }
    if (countF !== fav || countC !== con || countA !== ast) vFail("conteggi nominali non riconciliati");
    if (fav + con + ast !== vot) vFail("votanti != favorevoli+contrari+astenuti");
    if (pres < vot) vFail("presenti < votanti");
    if (app !== (fav > mag)) vFail("approvato incoerente");
    if (sec && totalKeys > 0) vFail("nominale su voto segreto");
    if (!sec && totalKeys === 0) vFail("nominale assente");
  }

  const actIds = new Set<string>();
  const referencedVoteIds = new Set<string>();
  const governmentVoteIds = new Set<string>();
  let parlCount = 0;
  let govCount = 0;
  let totalPhases = 0;
  const acts = root.acts as SenatoAct[];
  for (let i = 0; i < acts.length; i += 1) {
    const a = vObj(acts[i], SEN_ACT_KEYS, `acts[${i}]`);
    const id = vRegex(a.id, RE_SEN_ACT_ID, `acts[${i}].id`);
    if (actIds.has(id)) vFail("atto duplicato");
    actIds.add(id);
    const idDdl = vRegex(a.idDdl, RE_DIGITS, `acts[${i}].idDdl`);
    if (id !== `ddl-${idDdl}`) vFail("idDdl incoerente");
    vRegex(a.number, RE_SEN_ACT_NUM, `acts[${i}].number`);
    if (typeof a.natureId !== "string" || !SEN_NATURES.has(a.natureId)) vFail(`acts[${i}].natureId`);
    if (a.title !== null) vStr(a.title, `acts[${i}].title`);
    vRegex(a.presentedDate, RE_ISO_DATE, `acts[${i}].presentedDate`);
    if (!Array.isArray(a.phases) || a.phases.length < 1) vFail(`acts[${i}].phases`);
    totalPhases += a.phases.length;
    let prevProg = -1;
    let firstSenatePhase: SenatoActPhase | null = null;
    const validatedPhases: SenatoActPhase[] = new Array(a.phases.length);
    for (let j = 0; j < a.phases.length; j += 1) {
      const ph = vSenatoPhase(a.phases[j], `acts[${i}].phases[${j}]`);
      validatedPhases[j] = ph;
      if (ph.progressivo < prevProg) vFail("phases non ordinate");
      prevProg = ph.progressivo;
      if (firstSenatePhase === null && ph.ramo === "S") firstSenatePhase = ph;
    }
    const currentPhase = vSenatoPhase(a.currentPhase, `acts[${i}].currentPhase`);
    vStr(a.outcomeClass, `acts[${i}].outcomeClass`);
    const initKind = a.initiativeKind;
    if (initKind !== "parliamentary" && initKind !== "government") vFail(`acts[${i}].initiativeKind`);
    if (initKind === "parliamentary") parlCount += 1;
    else govCount += 1;
    if (!Array.isArray(a.formalProposers)) vFail(`acts[${i}].formalProposers`);
    for (let j = 0; j < a.formalProposers.length; j += 1) vStr(a.formalProposers[j], "formalProposers");
    if (!Array.isArray(a.governmentLabels)) vFail(`acts[${i}].governmentLabels`);
    for (let j = 0; j < a.governmentLabels.length; j += 1) vStr(a.governmentLabels[j], "governmentLabels");
    const firstSignerId = a.firstSignerId === null ? null : vDigitsStr(a.firstSignerId, "firstSignerId");
    if (!Array.isArray(a.coSignerIds)) vFail(`acts[${i}].coSignerIds`);
    const seenCo = new Set<string>();
    for (let j = 0; j < a.coSignerIds.length; j += 1) {
      const cid = vDigitsStr(a.coSignerIds[j], "coSignerIds");
      if (seenCo.has(cid) || (firstSignerId !== null && cid === firstSignerId)) vFail("coSignerIds incoerenti");
      seenCo.add(cid);
    }
    if (initKind === "government") {
      if (firstSignerId !== null || a.coSignerIds.length > 0 || a.formalProposers.length === 0 || a.governmentLabels.length === 0) {
        vFail("attribuzione iniziativa incoerente");
      }
      const extracted = new Set<string>();
      for (let j = 0; j < a.formalProposers.length; j += 1) {
        const match = /\(Gov\. ([^)]+)\)$/u.exec(a.formalProposers[j] as string);
        if (!match) vFail("Governo non riconciliato con i presentatori");
        extracted.add(`Governo ${match[1]}`);
      }
      const sortedLabels = [...extracted].sort();
      if (sortedLabels.length !== a.governmentLabels.length) vFail("Governo non riconciliato con i presentatori");
      for (let j = 0; j < sortedLabels.length; j += 1) {
        if (sortedLabels[j] !== a.governmentLabels[j]) vFail("Governo non riconciliato con i presentatori");
      }
    } else {
      if (firstSignerId === null || a.formalProposers.length > 0 || a.governmentLabels.length > 0) {
        vFail("attribuzione iniziativa incoerente");
      }
      const lowest = validatedPhases[0]!.progressivo;
      let hasInitialSenate = false;
      for (let j = 0; j < validatedPhases.length; j += 1) {
        const ph = validatedPhases[j]!;
        if (ph.progressivo === lowest && ph.kind === "presentato" && ph.ramo === "S") {
          hasInitialSenate = true;
          break;
        }
      }
      if (!hasInitialSenate) vFail("fase iniziale non presentata al Senato");
    }
    const officialPage = vUrl(a.officialPage, `acts[${i}].officialPage`);
    if (firstSenatePhase && officialPage !== `https://www.senato.it/leggi-e-documenti/disegni-di-legge/scheda-ddl?did=${firstSenatePhase.idFase}`) {
      vFail("officialPage non punta alla prima fase Senato");
    }
    const lastPhase = validatedPhases[validatedPhases.length - 1]!;
    let currentOk = sameSenatoPhase(currentPhase, lastPhase);
    if (!currentOk) {
      for (let j = 0; j < validatedPhases.length; j += 1) {
        const ph = validatedPhases[j]!;
        if (ph.progressivo === lastPhase.progressivo && sameSenatoPhase(ph, currentPhase)) {
          currentOk = true;
          break;
        }
      }
    }
    if (!currentOk) vFail("currentPhase non fra le fasi a progressivo massimo");
    if (!Array.isArray(a.finalVoteIds)) vFail(`acts[${i}].finalVoteIds`);
    for (let j = 0; j < a.finalVoteIds.length; j += 1) {
      const vid = vRegex(a.finalVoteIds[j], RE_SEN_VOTE_ID, "finalVoteIds");
      if (!voteIds.has(vid)) vFail("finalVoteId irrisolto");
      referencedVoteIds.add(vid);
      if (initKind === "government") governmentVoteIds.add(vid);
    }
  }

  if ((covByInit.parliamentary ?? 0) !== parlCount || (covByInit.government ?? 0) !== govCount) {
    vFail("coverage.actsByInitiative");
  }
  if (covPhases !== totalPhases) vFail("coverage.phases");
  if (covFinalVotesGov !== governmentVoteIds.size) vFail("coverage.finalVotesOnGovernmentActs");
  for (const vid of voteIds) {
    if (!referencedVoteIds.has(vid)) vFail("votazione non referenziata da alcun atto");
  }
  return raw as SenatoAttiVotiSnapshot;
}

// --------------------------------------------------------------------------- //
// Lazy shared snapshot loaders and indexes
// --------------------------------------------------------------------------- //

function getCameraSnapshot(): CameraAttiVotiSnapshot {
  return readCachedJsonSnapshot(
    "camera-atti-voti-xix",
    join(process.cwd(), "src/data/generated/camera-atti-voti-xix.json"),
    16 * 1024 * 1024,
    parseCameraAttiVotiFast,
  );
}

function getCameraPeopleSnapshot(): PoliticiCameraSnapshot {
  return readCachedJsonSnapshot(
    "politici-camera-xix",
    join(process.cwd(), "src/data/generated/politici-camera-xix.json"),
    4 * 1024 * 1024,
    parsePoliticiCameraSnapshot,
  );
}

function getSenatoSnapshot(): SenatoAttiVotiSnapshot {
  return readCachedJsonSnapshot(
    "senato-atti-voti-xix",
    join(process.cwd(), "src/data/generated/senato-atti-voti-xix.json"),
    16 * 1024 * 1024,
    parseSenatoAttiVotiFast,
  );
}

function getSenatoPeopleSnapshot(): PoliticiSenatoSnapshot {
  return readCachedJsonSnapshot(
    "politici-senato-xix",
    join(process.cwd(), "src/data/generated/politici-senato-xix.json"),
    4 * 1024 * 1024,
    parsePoliticiSenatoSnapshot,
  );
}

let cachedCameraVoteById: Map<string, CameraFinalVote> | null = null;
function getCameraVoteById() {
  if (cachedCameraVoteById) return cachedCameraVoteById;
  cachedCameraVoteById = new Map(getCameraSnapshot().finalVotes.map((vote) => [vote.id, vote]));
  return cachedCameraVoteById;
}

let cachedSenatoVoteById: Map<string, SenatoFinalVote> | null = null;
function getSenatoVoteById() {
  if (cachedSenatoVoteById) return cachedSenatoVoteById;
  cachedSenatoVoteById = new Map(getSenatoSnapshot().finalVotes.map((vote) => [vote.id, vote]));
  return cachedSenatoVoteById;
}

let cachedSenatoActsByVoteId: Map<string, SenatoAct[]> | null = null;
function getSenatoActsByVoteId() {
  if (cachedSenatoActsByVoteId) return cachedSenatoActsByVoteId;
  const map = new Map<string, SenatoAct[]>();
  for (const act of getSenatoSnapshot().acts) {
    for (const voteId of act.finalVoteIds) {
      let linked = map.get(voteId);
      if (!linked) {
        linked = [];
        map.set(voteId, linked);
      }
      linked.push(act);
    }
  }
  cachedSenatoActsByVoteId = map;
  return map;
}

let cachedCameraMembershipsByDeputy: Map<string, PoliticiCameraSnapshot["groupMemberships"]> | null = null;
function getCameraMembershipsByDeputy() {
  if (cachedCameraMembershipsByDeputy) return cachedCameraMembershipsByDeputy;
  cachedCameraMembershipsByDeputy = Map.groupBy(
    getCameraPeopleSnapshot().groupMemberships,
    (membership) => membership.deputyId,
  );
  return cachedCameraMembershipsByDeputy;
}

let cachedSenatoMembershipsBySenator: Map<string, PoliticiSenatoSnapshot["groupMemberships"]> | null = null;
function getSenatoMembershipsBySenator() {
  if (cachedSenatoMembershipsBySenator) return cachedSenatoMembershipsBySenator;
  cachedSenatoMembershipsBySenator = Map.groupBy(
    getSenatoPeopleSnapshot().groupMemberships,
    (membership) => membership.senatorId,
  );
  return cachedSenatoMembershipsBySenator;
}

let cachedSenatoNamesByGroup: Map<string, PoliticiSenatoSnapshot["groupNames"]> | null = null;
function getSenatoNamesByGroup() {
  if (cachedSenatoNamesByGroup) return cachedSenatoNamesByGroup;
  cachedSenatoNamesByGroup = Map.groupBy(
    getSenatoPeopleSnapshot().groupNames,
    (name) => name.groupId,
  );
  return cachedSenatoNamesByGroup;
}

const curatedCatalogSchema = z.object({
  schemaVersion: z.literal(1),
  allowedPositionHosts: z.array(z.string().regex(/^[a-z0-9.-]+\.[a-z]{2,}$/u)).min(1),
  comparisons: z.array(z.object({
    id: z.string().regex(/^[a-z0-9-]+$/u),
    chamber: z.enum(["camera", "senato"]),
    subject: z.object({ kind: z.enum(["person", "group"]), id: z.string().trim().min(1) }).strict(),
    position: z.object({
      date: z.iso.date(),
      summary: z.string().trim().min(1),
      sourceLabel: z.string().trim().min(1),
      sourceUrl: z.url(),
    }).strict(),
    actId: z.string().min(1),
    voteId: z.string().min(1),
    voteSourceUrl: z.url(),
  }).strict()).min(1),
}).strict();

export type ThemeVoteRow = {
  voteId: string;
  actId: string;
  actNumber: string;
  actTitle: string;
  officialPage: string;
  date: string;
  approved: boolean;
  confidenceVote: boolean;
  favorevoli: number;
  contrari: number;
  astenuti: number;
  ownVote: RepublicActVote;
  matchedNeedles: string[];
  linkedActs?: ThemeLinkedAct[];
};

export type ThemeLinkedAct = {
  id: string;
  number: string;
  title: string;
  officialPage: string;
};

export type ThemeVoteSummary = RepublicVoteStateCounts & {
  totale: number;
};

export type ThemeOptionStats = VoteThemeDefinition & {
  chamberVotes: number;
  expressedVotes: number;
};

export type ThemeYearBucket = RepublicVoteStateCounts & {
  year: string;
  events: number;
  cameraEvents: number;
  senatoEvents: number;
};

export type ThemeVotesResult = {
  personId: string;
  chamber: "camera" | "senato";
  theme: VoteThemeDefinition | null;
  query: string | null;
  periodLabel: string;
  observedDate: string;
  sourceUrl: string;
  sourceLabel: string;
  licenseLabel: string;
  summary: ThemeVoteSummary;
  votes: ThemeVoteRow[];
  years: ThemeYearBucket[];
  themes: ThemeOptionStats[];
  caveats: string[];
};

export type ThemeEventVoter = {
  personId: string;
  name: string;
  groupLabel: string | null;
  ownVote: RepublicActVote;
};

export type ThemeHistoryEventBase = {
  voteId: string;
  chamber: "camera" | "senato";
  actId: string;
  actNumber: string;
  actTitle: string;
  officialPage: string;
  date: string;
  approved: boolean;
  confidenceVote: boolean;
  favorevoli: number;
  contrari: number;
  astenuti: number;
  matchedNeedles: string[];
  linkedActs?: ThemeLinkedAct[];
};

export type ThemeHistoryEvent = ThemeHistoryEventBase & {
  /** Voti individuali espressi nel perimetro filtrato (F/C/A). */
  voters: {
    favorevoli: ThemeEventVoter[];
    contrari: ThemeEventVoter[];
    astenuti: ThemeEventVoter[];
  };
  groupVotes: ThemeGroupVote[];
};

export type ThemeGroupVote = {
  groupId: string | null;
  groupLabel: string;
  favorevoli: number;
  contrari: number;
  astenuti: number;
};

export type ThemeHistoryMember = {
  personId: string;
  name: string;
  chamber: "camera" | "senato";
  groupLabel: string | null;
  summary: ThemeVoteSummary;
  expressedVotes: number;
  years: ThemeYearBucket[];
  otherVotes: Record<string, Exclude<RepublicActVote, "F" | "C" | "A" | "non-rilevato">>;
};

export type ThemeChamberFilter = "tutti" | "camera" | "senato";

export type ThemeHistoryCoverage = Record<"camera" | "senato", {
  periodLabel: string;
  observedDate: string;
  acquiredAt: string;
  included: number;
  excluded: number;
}>;

export type ThemeHistoryResult = {
  theme: VoteThemeDefinition | null;
  query: string | null;
  personQuery: string | null;
  chamber: ThemeChamberFilter;
  expressedOnly: boolean;
  coverage: ThemeHistoryCoverage;
  cameraSourceUrl: string;
  cameraSourceLabel: string;
  senatoSourceUrl: string;
  senatoSourceLabel: string;
  senatoGroupSourceUrl: string;
  senatoGroupSourceLabel: string;
  events: ThemeHistoryEvent[];
  comparisons: CuratedComparison[];
  years: ThemeYearBucket[];
  members: ThemeHistoryMember[];
  themes: Array<VoteThemeDefinition & { chamberVotes: number }>;
  caveats: string[];
};

type IndexedVote = {
  event: ThemeHistoryEventBase;
  votesByNumericId: Readonly<Record<string, string>>;
};

function stripMarkup(value: string): string {
  return value.replace(/<[^>]+>/gu, " ").replace(/\s+/gu, " ").trim();
}

function normalizeNeedle(value: string): string {
  return value
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

type CompiledNeedle = Readonly<{
  raw: string;
  isPhrase: boolean;
  regex: RegExp | null;
  stem: string;
  allowPrefix: boolean;
}>;

type PreparedActTitle = Readonly<{
  cleanTitle: string;
  haystack: string;
  tokens: readonly string[];
  tokenSet: ReadonlySet<string>;
}>;

const MAX_COMPILED_NEEDLE_CACHE = 256;
const compiledNeedleCache = new Map<string, CompiledNeedle | null>();

function cacheCompiledNeedle(needle: string, compiled: CompiledNeedle | null): CompiledNeedle | null {
  if (compiledNeedleCache.size >= MAX_COMPILED_NEEDLE_CACHE) {
    const oldest = compiledNeedleCache.keys().next().value;
    if (oldest !== undefined) compiledNeedleCache.delete(oldest);
  }
  compiledNeedleCache.set(needle, compiled);
  return compiled;
}

function compileNeedle(needle: string): CompiledNeedle | null {
  const existing = compiledNeedleCache.get(needle);
  if (existing !== undefined) return existing;
  const n = normalizeNeedle(needle);
  if (!n) {
    return cacheCompiledNeedle(needle, null);
  }
  const parts = n.split(/\s+/u).filter(Boolean);
  let compiled: CompiledNeedle;
  if (parts.length > 1) {
    const pattern = parts.map(escapeRegExp).join("\\s+");
    compiled = {
      raw: needle,
      isPhrase: true,
      regex: new RegExp(`(?:^|\\s)${pattern}(?:$|\\s)`, "u"),
      stem: "",
      allowPrefix: false,
    };
  } else {
    const stem = parts[0]!;
    compiled = {
      raw: needle,
      isPhrase: false,
      regex: null,
      stem,
      allowPrefix: stem.length >= 4,
    };
  }
  return cacheCompiledNeedle(needle, compiled);
}

function matchesCompiledNeedle(prepared: PreparedActTitle, compiled: CompiledNeedle | null): boolean {
  if (!compiled) return false;
  if (compiled.isPhrase) return compiled.regex!.test(prepared.haystack);
  if (prepared.tokenSet.has(compiled.stem)) return true;
  if (!compiled.allowPrefix) return false;
  const tokens = prepared.tokens;
  const stem = compiled.stem;
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i]!.startsWith(stem)) return true;
  }
  return false;
}

function prepareActTitle(title: string): PreparedActTitle {
  const cleanTitle = stripMarkup(title);
  const haystack = normalizeNeedle(cleanTitle);
  const tokens = haystack ? haystack.split(/\s+/u).filter(Boolean) : [];
  return {
    cleanTitle,
    haystack,
    tokens,
    tokenSet: new Set(tokens),
  };
}

let cachedPreparedCameraActs: readonly { act: CameraAct; prepared: PreparedActTitle }[] | null = null;
function getPreparedCameraActs() {
  if (cachedPreparedCameraActs) return cachedPreparedCameraActs;
  const out: Array<{ act: CameraAct; prepared: PreparedActTitle }> = [];
  for (const act of getCameraSnapshot().acts) {
    if (!act.title || act.finalVoteIds.length === 0) continue;
    const prepared = prepareActTitle(act.title);
    if (prepared.haystack) out.push({ act, prepared });
  }
  cachedPreparedCameraActs = out;
  return out;
}

let cachedPreparedSenatoActs: readonly { act: SenatoAct; prepared: PreparedActTitle }[] | null = null;
function getPreparedSenatoActs() {
  if (cachedPreparedSenatoActs) return cachedPreparedSenatoActs;
  const out: Array<{ act: SenatoAct; prepared: PreparedActTitle }> = [];
  for (const act of getSenatoSnapshot().acts) {
    if (!act.title || act.finalVoteIds.length === 0) continue;
    const prepared = prepareActTitle(act.title);
    if (prepared.haystack) out.push({ act, prepared });
  }
  cachedPreparedSenatoActs = out;
  return out;
}

function matchPreparedTitle(
  prepared: PreparedActTitle,
  compiledNeedles: readonly (CompiledNeedle | null)[],
  compiledRefine: readonly (CompiledNeedle | null)[],
): string[] {
  for (let i = 0; i < compiledRefine.length; i += 1) {
    if (!matchesCompiledNeedle(prepared, compiledRefine[i]!)) return [];
  }
  let matched: string[] | null = null;
  for (let i = 0; i < compiledNeedles.length; i += 1) {
    const compiled = compiledNeedles[i]!;
    if (matchesCompiledNeedle(prepared, compiled)) {
      if (!matched) matched = [compiled.raw];
      else matched.push(compiled.raw);
    }
  }
  return matched ?? [];
}

function emptySummary(): ThemeVoteSummary {
  return { totale: 0, ...emptyRepublicVoteStateCounts() };
}

function accumulate(summary: ThemeVoteSummary, ownVote: RepublicActVote): void {
  summary.totale += 1;
  addRepublicVoteState(summary, ownVote);
}

function yearOf(date: string): string | null {
  const match = /^(\d{4})-/u.exec(date);
  return match?.[1] ?? null;
}

function emptyYearBucket(year: string): ThemeYearBucket {
  return {
    year,
    events: 0,
    cameraEvents: 0,
    senatoEvents: 0,
    ...emptyRepublicVoteStateCounts(),
  };
}

function accumulateYear(
  bucket: ThemeYearBucket,
  ownVote: RepublicActVote | null,
  chamber: "camera" | "senato" | null,
): void {
  bucket.events += 1;
  if (chamber === "camera") bucket.cameraEvents += 1;
  if (chamber === "senato") bucket.senatoEvents += 1;
  if (ownVote !== null) addRepublicVoteState(bucket, ownVote);
}

function yearsFromRows(
  rows: ReadonlyArray<{ date: string; ownVote: RepublicActVote; chamber?: "camera" | "senato" }>,
): ThemeYearBucket[] {
  const byYear = new Map<string, ThemeYearBucket>();
  for (const row of rows) {
    const year = yearOf(row.date);
    if (!year) continue;
    const bucket = byYear.get(year) ?? emptyYearBucket(year);
    accumulateYear(bucket, row.ownVote, row.chamber ?? null);
    byYear.set(year, bucket);
  }
  return [...byYear.values()].sort((left, right) => right.year.localeCompare(left.year));
}

function yearsFromEvents(events: readonly ThemeHistoryEvent[]): ThemeYearBucket[] {
  const byYear = new Map<string, ThemeYearBucket>();
  for (const event of events) {
    const year = yearOf(event.date);
    if (!year) continue;
    const bucket = byYear.get(year) ?? emptyYearBucket(year);
    accumulateYear(bucket, null, event.chamber);
    byYear.set(year, bucket);
  }
  return [...byYear.values()].sort((left, right) => right.year.localeCompare(left.year));
}

function sortVotes(rows: ThemeVoteRow[]): ThemeVoteRow[] {
  return [...rows].sort((left, right) => {
    const byDate = right.date.localeCompare(left.date);
    if (byDate !== 0) return byDate;
    return IT_COLLATOR.compare(left.actNumber, right.actNumber);
  });
}

function summarizeRows(rows: readonly ThemeVoteRow[]): ThemeVoteSummary {
  const summary = emptySummary();
  for (const vote of rows) accumulate(summary, vote.ownVote);
  return summary;
}

function expressedCount(summary: ThemeVoteSummary): number {
  return summary.favorevoli + summary.contrari + summary.astenuti;
}

function cameraGroupAt(numericId: string, date: string): string | null {
  const list = getCameraMembershipsByDeputy().get(`d${numericId}_19`);
  if (!list) return null;
  let found: string | null = null;
  for (let i = 0; i < list.length; i += 1) {
    const m = list[i]!;
    if (m.startDate <= date && (m.endDate === null || date < m.endDate)) {
      if (found !== null) return null;
      found = m.groupId;
    }
  }
  return found;
}

function senatoGroupAt(numericId: string, date: string): string | null {
  const list = getSenatoMembershipsBySenator().get(numericId);
  if (!list) return null;
  let found: string | null = null;
  for (let i = 0; i < list.length; i += 1) {
    const m = list[i]!;
    if (m.startDate <= date && (m.endDate === null || date <= m.endDate)) {
      if (found === null) found = m.groupId;
      else if (found !== m.groupId) return null;
    }
  }
  return found;
}

function senatoGroupLabel(groupId: string | null, date: string, compact = false): string {
  if (!groupId) return "Gruppo non determinato";
  const list = getSenatoNamesByGroup().get(groupId);
  if (!list) return "Gruppo non determinato";
  let match: PoliticiSenatoSnapshot["groupNames"][number] | null = null;
  for (let i = 0; i < list.length; i += 1) {
    const n = list[i]!;
    if (n.startDate <= date && (n.endDate === null || date <= n.endDate)) {
      if (match !== null) return "Gruppo non determinato";
      match = n;
    }
  }
  if (!match) return "Gruppo non determinato";
  return (compact ? match.shortLabel : match.label) ?? match.label;
}

function trustedHost(url: string, owners: readonly string[]): boolean {
  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase();
  return parsed.protocol === "https:"
    && owners.some((owner) => host === owner || host.endsWith(`.${owner}`));
}

export function parseCuratedComparisonCatalog(input: unknown) {
  const cameraSnapshot = getCameraSnapshot();
  const senatoSnapshot = getSenatoSnapshot();
  const cameraPeopleSnapshot = getCameraPeopleSnapshot();
  const senatoPeopleSnapshot = getSenatoPeopleSnapshot();
  const cameraVoteById = getCameraVoteById();
  const senatoVoteById = getSenatoVoteById();
  const catalog = curatedCatalogSchema.parse(input);
  const ids = new Set<string>();
  const sources = new Set<string>();
  return catalog.comparisons.map((record) => {
    if (ids.has(record.id)) throw new Error(`Confronto curato duplicato: ${record.id}`);
    ids.add(record.id);
    const sourceKey = `${record.chamber}:${record.subject.kind}:${record.subject.id}:${record.voteId}:${record.position.sourceUrl}`;
    if (sources.has(sourceKey)) throw new Error(`Fonte duplicata nel confronto ${record.id}`);
    sources.add(sourceKey);
    if (!trustedHost(record.position.sourceUrl, catalog.allowedPositionHosts)
      || !trustedHost(record.voteSourceUrl, [record.chamber === "camera" ? "camera.it" : "senato.it"])) {
      throw new Error(`Fonte non ammessa nel confronto ${record.id}`);
    }

    const acts = record.chamber === "camera" ? cameraSnapshot.acts : senatoSnapshot.acts;
    const vote = (record.chamber === "camera" ? cameraVoteById : senatoVoteById).get(record.voteId);
    const act = acts.find((item) => item.id === record.actId);
    if (!vote || !act?.finalVoteIds.includes(record.voteId)) {
      throw new Error(`Atto o votazione non risolti nel confronto ${record.id}`);
    }

    let label: string;
    let voteState: "F" | "C" | "A" | null = null;
    if (record.subject.kind === "person") {
      if (record.chamber === "camera") {
        const person = cameraPeopleSnapshot.deputies.find((item) => `dep-${item.numericId}` === record.subject.id);
        if (!person) throw new Error(`Persona non risolta nel confronto ${record.id}`);
        label = person.displayName;
        const state = vote.votes[person.numericId];
        if (state === "F" || state === "C" || state === "A") voteState = state;
      } else {
        const person = senatoPeopleSnapshot.senators.find((item) => `sen-${item.id}` === record.subject.id);
        if (!person) throw new Error(`Persona non risolta nel confronto ${record.id}`);
        label = person.displayName;
        const state = vote.votes[person.id.slice(1)];
        if (state === "F" || state === "C" || state === "A") voteState = state;
      }
      if (!voteState) throw new Error(`Voto personale non espresso nel confronto ${record.id}`);
    } else {
      const group = record.chamber === "camera"
        ? cameraPeopleSnapshot.groups.find((item) => item.id === record.subject.id)
        : senatoPeopleSnapshot.groups.find((item) => item.id === record.subject.id);
      if (!group || !Object.entries(vote.votes).some(([numericId, state]) =>
        (state === "F" || state === "C" || state === "A")
        && (record.chamber === "camera" ? cameraGroupAt(numericId, vote.date) : senatoGroupAt(numericId, vote.date)) === record.subject.id)) {
        throw new Error(`Gruppo senza voti espressi nel confronto ${record.id}`);
      }
      label = record.chamber === "camera" ? group.label : senatoGroupLabel(group.id, vote.date);
    }
    return { ...record, subject: { ...record.subject, label }, voteState };
  });
}

export type CuratedComparison = ReturnType<typeof parseCuratedComparisonCatalog>[number];

function getCuratedComparisons(): CuratedComparison[] {
  return readCachedJsonSnapshot(
    "politici-confronti-curati",
    join(process.cwd(), "src/data/politici-confronti-curati.json"),
    512 * 1024,
    parseCuratedComparisonCatalog,
  );
}

/** Index matching final votes once; reuse vote maps for every parliamentarian. */
const fixedThemeVoteIndexes = new Map<string, readonly IndexedVote[]>();

function indexChamberVotes(
  chamber: "camera" | "senato",
  needles: readonly string[],
  refineNeedles: readonly string[] = [],
): readonly IndexedVote[] {
  if (needles.length === 0) return [];
  const fixedTheme = refineNeedles.length === 0
    ? VOTE_THEMES.find((theme) => theme.needles === needles)
    : null;
  const cacheKey = fixedTheme ? `${chamber}:${fixedTheme.id}` : null;
  const cached = cacheKey ? fixedThemeVoteIndexes.get(cacheKey) : undefined;
  if (cached) return cached;
  const compiledNeedles = needles.map(compileNeedle);
  const compiledRefine = refineNeedles.length > 0 ? refineNeedles.map(compileNeedle) : [];
  const indexed = new Map<string, IndexedVote>();
  const finish = () => {
    const result = [...indexed.values()];
    if (cacheKey) fixedThemeVoteIndexes.set(cacheKey, result);
    return result;
  };
  if (chamber === "camera") {
    const cameraVoteById = getCameraVoteById();
    const preparedActs = getPreparedCameraActs();
    for (let i = 0; i < preparedActs.length; i += 1) {
      const { act, prepared } = preparedActs[i]!;
      const matched = matchPreparedTitle(prepared, compiledNeedles, compiledRefine);
      if (matched.length === 0) continue;
      for (const voteId of act.finalVoteIds) {
        const vote = cameraVoteById.get(voteId);
        if (!vote) continue;
        indexed.set(vote.id, {
          event: {
            voteId: vote.id,
            chamber: "camera",
            actId: act.id,
            actNumber: act.number,
            actTitle: prepared.cleanTitle,
            officialPage: act.officialPage,
            date: vote.date,
            approved: vote.approved,
            confidenceVote: vote.confidenceVote,
            favorevoli: vote.favorevoli,
            contrari: vote.contrari,
            astenuti: vote.astenuti,
            matchedNeedles: matched,
          },
          votesByNumericId: vote.votes,
        });
      }
    }
    return finish();
  }
  const senatoVoteById = getSenatoVoteById();
  const senatoActsByVoteId = getSenatoActsByVoteId();
  const preparedActs = getPreparedSenatoActs();
  for (let i = 0; i < preparedActs.length; i += 1) {
    const { act, prepared } = preparedActs[i]!;
    const matched = matchPreparedTitle(prepared, compiledNeedles, compiledRefine);
    if (matched.length === 0) continue;
    for (const voteId of act.finalVoteIds) {
      const vote = senatoVoteById.get(voteId);
      if (!vote) continue;
      const previous = indexed.get(vote.id);
      if (previous) {
        previous.event.matchedNeedles = [...new Set([...previous.event.matchedNeedles, ...matched])];
        continue;
      }
      indexed.set(vote.id, {
        event: {
          voteId: vote.id,
          chamber: "senato",
          actId: act.id,
          actNumber: act.number,
          actTitle: prepared.cleanTitle,
          officialPage: act.officialPage,
          date: vote.date,
          approved: vote.approved,
          confidenceVote: false,
          favorevoli: vote.favorevoli,
          contrari: vote.contrari,
          astenuti: vote.astenuti,
          matchedNeedles: matched,
          linkedActs: (senatoActsByVoteId.get(voteId) ?? []).map((linked) => ({
            id: linked.id,
            number: linked.number,
            title: stripMarkup(linked.title ?? `Disegno ${linked.number}`),
            officialPage: linked.officialPage,
          })),
        },
        votesByNumericId: vote.votes,
      });
    }
  }
  return finish();
}

function personRows(
  chamber: "camera" | "senato",
  numericId: string,
  needles: readonly string[],
  refineNeedles: readonly string[] = [],
): ThemeVoteRow[] {
  return indexChamberVotes(chamber, needles, refineNeedles).map((item) => ({
    ...item.event,
    ownVote: (item.votesByNumericId[numericId] ?? "non-rilevato") as RepublicActVote,
  }));
}

function themeStatsForPerson(
  chamber: "camera" | "senato",
  numericId: string,
): ThemeOptionStats[] {
  return VOTE_THEMES.map((theme) => {
    const indexed = indexChamberVotes(chamber, theme.needles);
    const summary = emptySummary();
    for (const item of indexed) {
      accumulate(summary, (item.votesByNumericId[numericId] ?? "non-rilevato") as RepublicActVote);
    }
    return {
      ...theme,
      chamberVotes: indexed.length,
      expressedVotes: expressedCount(summary),
    };
  });
}

let cachedThemeInventory: Array<VoteThemeDefinition & { chamberVotes: number }> | null = null;

function chamberThemeInventory(): Array<VoteThemeDefinition & { chamberVotes: number }> {
  if (cachedThemeInventory) return cachedThemeInventory;
  cachedThemeInventory = VOTE_THEMES.map((theme) => ({
    ...theme,
    chamberVotes:
      indexChamberVotes("camera", theme.needles).length
      + indexChamberVotes("senato", theme.needles).length,
  }));
  return cachedThemeInventory;
}

function resolveNeedles(themeId: string | null, queryRaw: string | null): {
  theme: VoteThemeDefinition | null;
  needles: readonly string[];
  refineNeedles: string[];
} | null {
  const theme = themeId ? VOTE_THEMES.find((item) => item.id === themeId) ?? null : null;
  if (themeId && !theme) return null;
  const queryNeedles = queryRaw && normalizeNeedle(queryRaw).length >= 3
    ? [normalizeNeedle(queryRaw)]
    : [];
  // Theme needles are OR'd; a free-text `q` with a theme *refines* (AND), it does not widen.
  if (theme) {
    return { theme, needles: theme.needles, refineNeedles: queryNeedles };
  }
  return { theme: null, needles: queryNeedles, refineNeedles: [] };
}

function numericIdFor(personId: string, chamber: "camera" | "senato"): string | null {
  if (chamber === "camera" && personId.startsWith("dep-")) return personId.slice("dep-".length);
  if (chamber === "senato" && personId.startsWith("sen-s")) return personId.slice("sen-s".length);
  return null;
}

const CAVEATS = [
  "I temi raggruppano votazioni finali il cui titolo ufficiale contiene le parole chiave del tema: non sono una classificazione ufficiale di Camera o Senato.",
  "Gli snapshot della XIX legislatura includono votazioni finali su atti parlamentari e governativi verificati; al Senato restano fuori gli altri tipi di iniziativa e gli atti senza una fase Senato ammissibile.",
  "Una ricerca senza votazioni finali collegate non prova assenza di attività sul tema: molte proposte non arrivano al voto d’aula nello snapshot.",
  "Il voto individuale segue i codici ufficiali della fonte: mancata partecipazione, presenza senza voto, missione o congedo e dato non rilevato restano stati distinti.",
  "Se una persona non compare nelle liste nominali della votazione, il dato resta «non rilevato»: non viene trasformato in assenza o mancata partecipazione.",
  "Gli snapshot non includono uno storico completo dei mandati: «fuori mandato» resta non disponibile, distinto dallo zero e dal dato non rilevato.",
  "La distribuzione per gruppo usa le appartenenze ufficiali alla data del voto: Camera e Senato conservano le rispettive semantiche temporali. Le denominazioni Camera vengono dal roster corrente e possono riflettere nomi successivi; quelle Senato sono storiche.",
  "La distribuzione conta tutti i voti nominali, anche di ex parlamentari; l'elenco delle persone mostra soltanto il roster corrente nel perimetro dei filtri. Il gruppo nell'elenco è corrente, quello accanto a un voto è storico.",
] as const;

export function listVoteThemesForChamber(chamber: "camera" | "senato") {
  return VOTE_THEMES.map((theme) => ({
    ...theme,
    chamberVotes: indexChamberVotes(chamber, theme.needles).length,
  }));
}

export function getRepubblicaThemeVotes(options: {
  personId: string;
  themeId?: string | null;
  query?: string | null;
}): ThemeVotesResult | null {
  const person = findRepublicPerson(options.personId);
  if (!person || (person.chamberId !== "camera" && person.chamberId !== "senato")) return null;

  const chamber = person.chamberId;
  const themeId = options.themeId?.trim() || null;
  const queryRaw = options.query?.trim() || null;
  const resolved = resolveNeedles(themeId, queryRaw);
  if (!resolved) return null;
  const { theme, needles, refineNeedles } = resolved;
  const numericId = numericIdFor(person.id, chamber);
  if (!numericId) return null;

  const votes = needles.length === 0
    ? []
    : sortVotes(personRows(chamber, numericId, needles, refineNeedles));

  const summary = summarizeRows(votes);
  const cameraSnapshot = chamber === "camera" ? getCameraSnapshot() : null;
  const senatoSnapshot = chamber === "senato" ? getSenatoSnapshot() : null;
  const source = chamber === "camera" ? cameraSnapshot!.provenance : senatoSnapshot!.provenance;
  const period = chamber === "camera" ? cameraSnapshot!.period : senatoSnapshot!.period;

  return {
    personId: person.id,
    chamber,
    theme,
    query: queryRaw,
    periodLabel: period.label,
    observedDate: period.observedDate,
    sourceUrl: source.landingUrl,
    sourceLabel: source.title,
    licenseLabel: source.license,
    summary,
    votes,
    years: yearsFromRows(votes.map((vote) => ({ date: vote.date, ownVote: vote.ownVote, chamber }))),
    themes: themeStatsForPerson(chamber, numericId),
    caveats: [...CAVEATS],
  };
}

const MAX_THEME_HISTORY_CACHE = 128;
const themeHistoryCache = new Map<string, ThemeHistoryResult>();

export function getThemeVoteHistory(options: {
  themeId?: string | null;
  query?: string | null;
  personQuery?: string | null;
  chamber?: ThemeChamberFilter | null;
  expressedOnly?: boolean | null;
}): ThemeHistoryResult | null {
  const themeId = options?.themeId?.trim() || null;
  const queryRaw = options?.query?.trim() || null;
  const personQueryRaw = options?.personQuery?.trim() || null;
  const chamber: ThemeChamberFilter = options?.chamber === "camera" || options?.chamber === "senato"
    ? options.chamber
    : "tutti";
  const personTokens = personQueryRaw
    ? normalizeNeedle(personQueryRaw).split(/\s+/u).filter(Boolean)
    : [];
  // Default: only expressed voters, unless searching a name (include every state) or explicitly disabled.
  const expressedOnly = options?.expressedOnly === false
    ? false
    : options?.expressedOnly === true
      ? true
      : personTokens.length === 0;

  const resolved = resolveNeedles(themeId, queryRaw);
  if (!resolved) {
    return null;
  }

  const cacheKey = JSON.stringify([themeId, queryRaw, personQueryRaw, chamber, expressedOnly]);
  const cachedResult = themeHistoryCache.get(cacheKey);
  if (cachedResult !== undefined) return cachedResult;

  const { theme, needles, refineNeedles } = resolved;

  const cameraIndexed = chamber === "senato" ? [] : indexChamberVotes("camera", needles, refineNeedles);
  const senatoIndexed = chamber === "camera" ? [] : indexChamberVotes("senato", needles, refineNeedles);
  const indexedByKey = new Map<string, IndexedVote>();
  for (let i = 0; i < cameraIndexed.length; i += 1) {
    const item = cameraIndexed[i]!;
    indexedByKey.set(`camera:${item.event.voteId}`, item);
  }
  for (let i = 0; i < senatoIndexed.length; i += 1) {
    const item = senatoIndexed[i]!;
    indexedByKey.set(`senato:${item.event.voteId}`, item);
  }

  const members: ThemeHistoryMember[] = [];
  let events: ThemeHistoryEvent[] = [];
  let comparisons: CuratedComparison[] = [];

  if (indexedByKey.size > 0) {
    const graph = getRepubblicaGraph();
    const groups = new Map(graph.groups.map((group) => [group.id, group]));
    const votersByEvent = new Map<string, ThemeHistoryEvent["voters"]>();

    const historicalCameraGroupLabel = (groupId: string | null, compact = false): string => {
      if (groupId === null) return "Gruppo non determinato";
      const group = groups.get(`camera-${groupId}`);
      return (compact ? group?.shortLabel : group?.label) ?? "Gruppo non determinato";
    };

    const groupAt = (ch: "camera" | "senato", numericId: string, date: string): string | null =>
      ch === "camera" ? cameraGroupAt(numericId, date) : senatoGroupAt(numericId, date);

    const groupLabelAt = (ch: "camera" | "senato", groupId: string | null, date: string, compact = false): string =>
      ch === "camera"
        ? historicalCameraGroupLabel(groupId, compact)
        : senatoGroupLabel(groupId, date, compact);

    const groupVotes = (item: IndexedVote): ThemeGroupVote[] => {
      const buckets = new Map<string, ThemeGroupVote>();
      const votesMap = item.votesByNumericId;
      for (const numericId in votesMap) {
        if (!Object.hasOwn(votesMap, numericId)) continue;
        const vote = votesMap[numericId];
        if (vote !== "F" && vote !== "C" && vote !== "A") continue;
        const groupId = groupAt(item.event.chamber, numericId, item.event.date);
        const key = groupId ?? "unknown";
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = {
            groupId,
            groupLabel: groupLabelAt(item.event.chamber, groupId, item.event.date),
            favorevoli: 0,
            contrari: 0,
            astenuti: 0,
          };
          buckets.set(key, bucket);
        }
        bucket[REPUBLIC_VOTE_STATE_META[vote].countKey] += 1;
      }
      return [...buckets.values()].sort((left, right) => (
        (right.favorevoli + right.contrari + right.astenuti)
        - (left.favorevoli + left.contrari + left.astenuti)
        || IT_COLLATOR.compare(left.groupLabel, right.groupLabel)
      ));
    };

    const emptyVoters = (): ThemeHistoryEvent["voters"] => ({
      favorevoli: [],
      contrari: [],
      astenuti: [],
    });

    const ensureVoters = (key: string): ThemeHistoryEvent["voters"] => {
      let existing = votersByEvent.get(key);
      if (!existing) {
        existing = emptyVoters();
        votersByEvent.set(key, existing);
      }
      return existing;
    };

    for (const person of graph.people) {
      if (person.chamberId !== "camera" && person.chamberId !== "senato") continue;
      if (chamber !== "tutti" && person.chamberId !== chamber) continue;
      const numericId = numericIdFor(person.id, person.chamberId);
      if (!numericId) continue;
      if (personTokens.length > 0) {
        const haystack = normalizeNeedle(person.displayName);
        if (!personTokens.every((token) => haystack.includes(token))) continue;
      }

      const indexed = person.chamberId === "camera" ? cameraIndexed : senatoIndexed;
      if (indexed.length === 0) continue;

      const summary = emptySummary();
      const otherVotes: ThemeHistoryMember["otherVotes"] = {};
      const yearRows: Array<{ date: string; ownVote: RepublicActVote; chamber: "camera" | "senato" }> = [];
      const group = person.groupId ? groups.get(person.groupId) : null;
      const groupLabel = group?.shortLabel ?? group?.label ?? null;

      for (let i = 0; i < indexed.length; i += 1) {
        const item = indexed[i]!;
        const ownVote = (item.votesByNumericId[numericId] ?? "non-rilevato") as RepublicActVote;
        accumulate(summary, ownVote);
        if (ownVote !== "F" && ownVote !== "C" && ownVote !== "A" && ownVote !== "non-rilevato") {
          otherVotes[item.event.voteId] = ownVote;
        }
        yearRows.push({ date: item.event.date, ownVote, chamber: person.chamberId });
        if (ownVote === "F" || ownVote === "C" || ownVote === "A") {
          const eventGroupLabel = groupLabelAt(
            person.chamberId,
            groupAt(person.chamberId, numericId, item.event.date),
            item.event.date,
            true,
          );
          const voters = ensureVoters(`${item.event.chamber}:${item.event.voteId}`);
          voters[REPUBLIC_VOTE_STATE_META[ownVote].countKey].push({
            personId: person.id,
            name: person.displayName,
            groupLabel: eventGroupLabel,
            ownVote,
          });
        }
      }
      const expressed = expressedCount(summary);
      if (expressedOnly && expressed === 0) continue;

      members.push({
        personId: person.id,
        name: person.displayName,
        chamber: person.chamberId,
        groupLabel,
        summary,
        expressedVotes: expressed,
        years: yearsFromRows(yearRows),
        otherVotes,
      });
    }

    members.sort((left, right) =>
      right.expressedVotes - left.expressedVotes
      || IT_BASE_COLLATOR.compare(left.name, right.name)
      || left.personId.localeCompare(right.personId));

    for (const bucket of votersByEvent.values()) {
      for (const list of Object.values(bucket)) {
        list.sort((left, right) => IT_BASE_COLLATOR.compare(left.name, right.name)
          || left.personId.localeCompare(right.personId));
      }
    }

    events = [...indexedByKey.values()]
      .map((item) => ({
        ...item.event,
        groupVotes: groupVotes(item),
        voters: votersByEvent.get(`${item.event.chamber}:${item.event.voteId}`)
          ?? emptyVoters(),
      }))
      .sort((left, right) => {
        const byDate = right.date.localeCompare(left.date);
        if (byDate !== 0) return byDate;
        return IT_COLLATOR.compare(left.actNumber, right.actNumber);
      });

    const eventKeySet = new Set(events.map((event) => `${event.chamber}:${event.voteId}`));
    comparisons = getCuratedComparisons().filter((comparison) =>
      eventKeySet.has(`${comparison.chamber}:${comparison.voteId}`));
  }

  const cameraSnapshot = getCameraSnapshot();
  const senatoSnapshot = getSenatoSnapshot();
  const senatoPeopleSnapshot = getSenatoPeopleSnapshot();

  const result: ThemeHistoryResult = {
    theme,
    query: queryRaw,
    personQuery: personQueryRaw,
    chamber,
    expressedOnly,
    coverage: {
      camera: {
        periodLabel: cameraSnapshot.period.label,
        observedDate: cameraSnapshot.period.observedDate,
        acquiredAt: cameraSnapshot.provenance.acquiredAt,
        included: cameraSnapshot.coverage.finalVotes,
        excluded: cameraSnapshot.coverage.finalVotesExcluded,
      },
      senato: {
        periodLabel: senatoSnapshot.period.label,
        observedDate: senatoSnapshot.period.observedDate,
        acquiredAt: senatoSnapshot.provenance.acquiredAt,
        included: senatoSnapshot.coverage.finalVotes,
        excluded: senatoSnapshot.coverage.finalVotesOnOtherActs,
      },
    },
    cameraSourceUrl: cameraSnapshot.provenance.landingUrl,
    cameraSourceLabel: cameraSnapshot.provenance.title,
    senatoSourceUrl: senatoSnapshot.provenance.landingUrl,
    senatoSourceLabel: senatoSnapshot.provenance.title,
    senatoGroupSourceUrl: senatoPeopleSnapshot.source.groupHistory.endpointUrl,
    senatoGroupSourceLabel: `Senato · storico gruppi parlamentari (acquisito il ${senatoPeopleSnapshot.source.groupHistory.observedDate})`,
    events,
    comparisons,
    years: yearsFromEvents(events),
    members,
    themes: chamberThemeInventory(),
    caveats: [...CAVEATS],
  };

  if (themeHistoryCache.size >= MAX_THEME_HISTORY_CACHE) {
    const oldest = themeHistoryCache.keys().next().value;
    if (oldest !== undefined) themeHistoryCache.delete(oldest);
  }
  themeHistoryCache.set(cacheKey, result);
  return result;
}

export const __testOnly_cameraGroupAt = cameraGroupAt;
export const __testOnly_senatoGroupAt = senatoGroupAt;
