import { z } from "zod";

const SENATO_VOTE_CODES = ["F", "C", "A", "P", "M"] as const;
const SENATO_VOTE_CODE_SET = new Set<string>(SENATO_VOTE_CODES);

const isoDateTime = z.string().datetime({ offset: true });
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const sha256 = z.string().regex(/^[0-9a-f]{64}$/u);

const actId = z.string().regex(/^ddl-\d+$/u);
const numericId = z.string().regex(/^\d+$/u);
const voteId = z.string().regex(/^19-\d+-\d+$/u);
const sessionId = z.string().regex(/^19-\d+$/u);
const voteCode = z.enum(SENATO_VOTE_CODES);

const phaseSchema = z
  .object({
    ddlUri: z.string().url(),
    idFase: numericId,
    fase: z.string().regex(/^[SC]\.\d+(?:[-/][0-9A-Za-z]+)*$/u),
    ramo: z.enum(["S", "C"]),
    progressivo: z.number().int().nonnegative(),
    kind: z.enum(["presentato", "trasmesso"]),
    presentedDate: isoDate,
    state: z.string().min(1),
    stateDate: isoDate,
  })
  .strict();

export type SenatoActPhase = z.infer<typeof phaseSchema>;

const actSchema = z
  .object({
    id: actId,
    idDdl: numericId,
    number: z.string().regex(/^S\.\d+(?:[-/][0-9A-Za-z]+)*$/u),
    natureId: z.enum([
      "ordinaria", "costituzionale", "di conversione di decreto-legge",
      "di approvazione di bilancio",
    ]),
    title: z.string().min(1).nullable(),
    presentedDate: isoDate,
    phases: z.array(phaseSchema).min(1),
    currentPhase: phaseSchema,
    outcomeClass: z.string().min(1),
    initiativeKind: z.enum(["parliamentary", "government"]),
    formalProposers: z.array(z.string().min(1)),
    governmentLabels: z.array(z.string().min(1)),
    firstSignerId: numericId.nullable(),
    coSignerIds: z.array(numericId),
    finalVoteIds: z.array(voteId),
    officialPage: z.string().url(),
  })
  .strict();

export type SenatoAct = z.infer<typeof actSchema>;

const finalVoteHeaderSchema = z
  .object({
    id: voteId,
    uri: z.string().url(),
    label: z.string().min(1),
    esito: z.string().min(1),
    favorevoli: z.number().int().nonnegative(),
    contrari: z.number().int().nonnegative(),
    astenuti: z.number().int().nonnegative(),
    presenti: z.number().int().nonnegative(),
    votanti: z.number().int().nonnegative(),
    maggioranza: z.number().int().nonnegative(),
    voteType: z.string().min(1),
    sessionId,
    sessionUri: z.string().url(),
    date: isoDate,
    approved: z.boolean(),
    secret: z.boolean(),
  })
  .strict();

const finalVoteSchema = finalVoteHeaderSchema
  .extend({
    votes: z.record(numericId, voteCode),
  })
  .strict();

export type SenatoFinalVote = z.infer<typeof finalVoteSchema>;

const pagedResponseSchema = z
  .object({
    pages: z.number().int().positive(),
    rows: z.number().int().positive(),
    bytes: z.number().int().positive(),
    sha256,
  })
  .strict();

const senatoAttiVotiBaseObjectSchema = z
  .object({
    schemaVersion: z.literal(1),
    chamber: z.literal("senato"),
    legislature: z
      .object({
        number: z.literal(19),
        id: z.literal("19"),
        label: z.string().min(1),
        uri: z.string().url(),
        startDate: isoDate,
      })
      .strict(),
    period: z
      .object({
        kind: z.literal("legislature-to-date"),
        startDate: isoDate,
        observedDate: isoDate,
        label: z.string().min(1),
      })
      .strict(),
    soldi: z
      .object({
        present: z.literal(false),
        note: z.string().min(1),
      })
      .strict(),
    provenance: z
      .object({
        kind: z.literal("official-sparql"),
        owner: z.string().min(1),
        title: z.string().min(1),
        endpointUrl: z.string().url(),
        landingUrl: z.string().url(),
        license: z.string().min(1),
        licenseUrl: z.string().url(),
        legislatureUri: z.string().url(),
        acquiredAt: isoDateTime,
        responses: z
          .object({
            phases: pagedResponseSchema,
            signers: pagedResponseSchema,
            governmentInitiatives: pagedResponseSchema,
            finalVotes: pagedResponseSchema,
            disegniXix: pagedResponseSchema,
            sessions: pagedResponseSchema,
            nominalVotes: z
              .object({
                count: z.number().int().positive(),
                batches: z.number().int().positive(),
                rows: z.number().int().positive(),
                bytes: z.number().int().positive(),
                sha256,
              })
              .strict(),
          })
          .strict(),
        gap: z.string().min(1),
      })
      .strict(),
    outcomeClasses: z
      .array(
        z
          .object({
            id: z.string().min(1),
            label: z.string().min(1),
            officialStates: z.array(z.string().min(1)).min(1),
          })
          .strict(),
      )
      .min(1),
    coverage: z
      .object({
        acts: z.number().int().positive(),
        actsByNature: z.record(z.string(), z.number().int().positive()),
        actsByInitiative: z.record(z.string(), z.number().int().positive()),
        phases: z.number().int().positive(),
        actsWithMultiplePhases: z.number().int().nonnegative(),
        signatures: z.number().int().nonnegative(),
        actsObservedWithInitiative: z.number().int().positive(),
        actsExcludedOtherInitiative: z.number().int().nonnegative(),
        actsExcludedNoEligibleSenatePhase: z.number().int().nonnegative(),
        finalVotes: z.number().int().nonnegative(),
        finalVotesOnGovernmentActs: z.number().int().nonnegative(),
        finalVotesOnOtherActs: z.number().int().nonnegative(),
        nominalVotes: z.number().int().nonnegative(),
        secretFinalVotes: z.number().int().nonnegative(),
        senatorsAsFirstSigner: z.number().int().nonnegative(),
        senatorsAsCoSigner: z.number().int().nonnegative(),
        actsByOutcomeClass: z.record(z.string(), z.number().int().positive()),
      })
      .strict(),
    acts: z.array(actSchema).min(1),
    caveats: z.array(z.string().min(1)).min(6),
  })
  .strict();

function checkSenatoAttiVotiInvariants(
  value: SenatoAttiVotiSnapshot,
  onIssue: (message: string, path: (string | number)[]) => void,
): void {
  if (value.coverage.acts !== value.acts.length) {
    onIssue("coverage.acts", ["coverage", "acts"]);
  }
  if (value.coverage.finalVotes !== value.finalVotes.length) {
    onIssue("coverage.finalVotes", ["coverage", "finalVotes"]);
  }
  if (value.coverage.actsObservedWithInitiative !== value.acts.length
    + value.coverage.actsExcludedOtherInitiative
    + value.coverage.actsExcludedNoEligibleSenatePhase) {
    onIssue("coverage.actsObservedWithInitiative", ["coverage"]);
  }
  for (const kind of ["parliamentary", "government"] as const) {
    if ((value.coverage.actsByInitiative[kind] ?? 0)
      !== value.acts.filter((act) => act.initiativeKind === kind).length) {
      onIssue("coverage.actsByInitiative", ["coverage"]);
    }
  }
  if (
    value.coverage.phases !==
    value.acts.reduce((sum, act) => sum + act.phases.length, 0)
  ) {
    onIssue("coverage.phases", ["coverage", "phases"]);
  }
  const voteIds = new Set(value.finalVotes.map((vote) => vote.id));
  if (voteIds.size !== value.finalVotes.length) {
    onIssue("votazione duplicata", ["finalVotes"]);
  }
  const actIds = new Set<string>();
  for (const [index, act] of value.acts.entries()) {
    if (actIds.has(act.id)) {
      onIssue("atto duplicato", ["acts", index, "id"]);
    }
    actIds.add(act.id);
    if (act.id !== `ddl-${act.idDdl}`) {
      onIssue("idDdl incoerente", ["acts", index, "idDdl"]);
    }
    const progressivi = act.phases.map((phase) => phase.progressivo);
    const sorted = [...progressivi].sort((a, b) => a - b);
    if (progressivi.some((prog, i) => prog !== sorted[i])) {
      onIssue("phases non ordinate", ["acts", index, "phases"]);
    }
    const lowest = progressivi[0];
    if (act.initiativeKind === "parliamentary" &&
      !act.phases.some(
        (phase) => phase.progressivo === lowest && phase.kind === "presentato" && phase.ramo === "S",
      )
    ) {
      onIssue("fase iniziale non presentata al Senato", ["acts", index, "phases"]);
    }
    if (act.initiativeKind === "government"
      ? act.firstSignerId !== null || act.coSignerIds.length > 0
        || act.formalProposers.length === 0 || act.governmentLabels.length === 0
      : act.firstSignerId === null || act.formalProposers.length > 0 || act.governmentLabels.length > 0) {
      onIssue("attribuzione iniziativa incoerente", ["acts", index]);
    }
    if (act.initiativeKind === "government") {
      const labels = act.formalProposers.map((presenter) => {
        const match = /\(Gov\. ([^)]+)\)$/u.exec(presenter);
        return match ? `Governo ${match[1]}` : null;
      });
      if (labels.includes(null) || JSON.stringify(act.governmentLabels)
        !== JSON.stringify([...new Set(labels.filter((label): label is string => label !== null))].sort())) {
        onIssue("Governo non riconciliato con i presentatori", ["acts", index, "governmentLabels"]);
      }
    }
    const presented = act.phases.find((phase) => phase.ramo === "S");
    if (
      presented
      && act.officialPage
        !== `https://www.senato.it/leggi-e-documenti/disegni-di-legge/scheda-ddl?did=${presented.idFase}`
    ) {
      onIssue("officialPage non punta alla prima fase Senato", ["acts", index, "officialPage"]);
    }
    const last = act.phases[act.phases.length - 1]!;
    const currentOk =
      JSON.stringify(act.currentPhase) === JSON.stringify(last) ||
      act.phases.some(
        (phase) =>
          phase.progressivo === last.progressivo &&
          JSON.stringify(phase) === JSON.stringify(act.currentPhase),
      );
    if (!currentOk) {
      onIssue("currentPhase non fra le fasi a progressivo massimo", ["acts", index, "currentPhase"]);
    }
    const coSigners = new Set(act.coSignerIds);
    if (coSigners.size !== act.coSignerIds.length
      || (act.firstSignerId !== null && coSigners.has(act.firstSignerId))) {
      onIssue("coSignerIds incoerenti", ["acts", index, "coSignerIds"]);
    }
    for (const linked of act.finalVoteIds) {
      if (!voteIds.has(linked)) {
        onIssue("finalVoteId irrisolto", ["acts", index, "finalVoteIds"]);
      }
    }
  }
  for (const [index, vote] of value.finalVotes.entries()) {
    if (!vote.id.startsWith(`${vote.sessionId}-`)) {
      onIssue("sessionId incoerente con id", ["finalVotes", index, "sessionId"]);
    }
    let f = 0;
    let c = 0;
    let a = 0;
    let voteCount = 0;
    for (const key in vote.votes) {
      if (!Object.hasOwn(vote.votes, key)) continue;
      voteCount += 1;
      const code = vote.votes[key];
      if (code === "F") f += 1;
      else if (code === "C") c += 1;
      else if (code === "A") a += 1;
    }
    if (f !== vote.favorevoli || c !== vote.contrari || a !== vote.astenuti) {
      onIssue("conteggi nominali non riconciliati", ["finalVotes", index, "votes"]);
    }
    if (vote.favorevoli + vote.contrari + vote.astenuti !== vote.votanti) {
      onIssue("votanti != favorevoli+contrari+astenuti", ["finalVotes", index, "votanti"]);
    }
    if (vote.presenti < vote.votanti) {
      onIssue("presenti < votanti", ["finalVotes", index, "presenti"]);
    }
    if (vote.approved !== (vote.favorevoli > vote.maggioranza)) {
      onIssue("approvato incoerente", ["finalVotes", index, "approved"]);
    }
    if (vote.secret && voteCount > 0) {
      onIssue("nominale su voto segreto", ["finalVotes", index, "secret"]);
    }
    if (!vote.secret && voteCount === 0) {
      onIssue("nominale assente", ["finalVotes", index, "votes"]);
    }
  }
  const referencedVoteIds = new Set(value.acts.flatMap((act) => act.finalVoteIds));
  const governmentVoteIds = new Set(value.acts.filter((act) => act.initiativeKind === "government")
    .flatMap((act) => act.finalVoteIds));
  if (value.coverage.finalVotesOnGovernmentActs !== governmentVoteIds.size) {
    onIssue("coverage.finalVotesOnGovernmentActs", ["coverage"]);
  }
  for (const [index, vote] of value.finalVotes.entries()) {
    if (!referencedVoteIds.has(vote.id)) {
      onIssue("votazione non referenziata da alcun atto", ["finalVotes", index, "id"]);
    }
  }
}

export const senatoAttiVotiSnapshotSchema = z
  .object({
    schemaVersion: senatoAttiVotiBaseObjectSchema.shape.schemaVersion,
    chamber: senatoAttiVotiBaseObjectSchema.shape.chamber,
    legislature: senatoAttiVotiBaseObjectSchema.shape.legislature,
    period: senatoAttiVotiBaseObjectSchema.shape.period,
    soldi: senatoAttiVotiBaseObjectSchema.shape.soldi,
    provenance: senatoAttiVotiBaseObjectSchema.shape.provenance,
    outcomeClasses: senatoAttiVotiBaseObjectSchema.shape.outcomeClasses,
    coverage: senatoAttiVotiBaseObjectSchema.shape.coverage,
    acts: senatoAttiVotiBaseObjectSchema.shape.acts,
    finalVotes: z.array(finalVoteSchema).min(1),
    caveats: senatoAttiVotiBaseObjectSchema.shape.caveats,
  })
  .strict()
  .superRefine((value, ctx) => {
    checkSenatoAttiVotiInvariants(value, (message, path) => {
      ctx.addIssue({ code: "custom", message, path });
    });
  });

export type SenatoAttiVotiSnapshot = z.infer<typeof senatoAttiVotiSnapshotSchema>;

function isAsciiDigits(value: string): boolean {
  if (value.length === 0) return false;
  for (let i = 0; i < value.length; i += 1) {
    const c = value.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

/**
 * Validates the snapshot using the exact Zod schemas for the header, acts, and
 * vote metadata while scanning the nominal vote maps in a single pass without
 * per-entry Zod closure overhead. Produces byte-identical output to
 * `senatoAttiVotiSnapshotSchema.parse`.
 */
export function parseSenatoAttiVotiSnapshot(raw: unknown): SenatoAttiVotiSnapshot {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return senatoAttiVotiSnapshotSchema.parse(raw);
  }
  const rec = raw as Record<string, unknown>;
  if (!Object.hasOwn(rec, "finalVotes") || !Array.isArray(rec.finalVotes) || rec.finalVotes.length === 0) {
    return senatoAttiVotiSnapshotSchema.parse(raw);
  }
  const { finalVotes: rawFinalVotes, ...rest } = rec;
  const parsedBase = senatoAttiVotiBaseObjectSchema.parse(rest);
  const finalVotes = new Array<SenatoFinalVote>(rawFinalVotes.length);
  for (let i = 0; i < rawFinalVotes.length; i += 1) {
    const rawVote = rawFinalVotes[i];
    if (!rawVote || typeof rawVote !== "object" || Array.isArray(rawVote) || !Object.hasOwn(rawVote, "votes")) {
      return senatoAttiVotiSnapshotSchema.parse(raw);
    }
    const { votes: rawVotes, ...voteHeaderRaw } = rawVote as Record<string, unknown>;
    const header = finalVoteHeaderSchema.parse(voteHeaderRaw);
    if (!rawVotes || typeof rawVotes !== "object" || Array.isArray(rawVotes)) {
      return senatoAttiVotiSnapshotSchema.parse(raw);
    }
    const votesRec = rawVotes as Record<string, unknown>;
    const votesOut: Record<string, (typeof SENATO_VOTE_CODES)[number]> = {};
    for (const key in votesRec) {
      if (!Object.hasOwn(votesRec, key)) continue;
      const val = votesRec[key];
      if (!isAsciiDigits(key) || typeof val !== "string" || !SENATO_VOTE_CODE_SET.has(val)) {
        return senatoAttiVotiSnapshotSchema.parse(raw);
      }
      votesOut[key] = val as (typeof SENATO_VOTE_CODES)[number];
    }
    finalVotes[i] = { ...header, votes: votesOut };
  }
  const snapshot: SenatoAttiVotiSnapshot = {
    schemaVersion: parsedBase.schemaVersion,
    chamber: parsedBase.chamber,
    legislature: parsedBase.legislature,
    period: parsedBase.period,
    soldi: parsedBase.soldi,
    provenance: parsedBase.provenance,
    outcomeClasses: parsedBase.outcomeClasses,
    coverage: parsedBase.coverage,
    acts: parsedBase.acts,
    finalVotes,
    caveats: parsedBase.caveats,
  };
  const issues: z.ZodIssue[] = [];
  checkSenatoAttiVotiInvariants(snapshot, (message, path) => {
    issues.push({ code: "custom", message, path });
  });
  if (issues.length > 0) throw new z.ZodError(issues);
  return snapshot;
}
