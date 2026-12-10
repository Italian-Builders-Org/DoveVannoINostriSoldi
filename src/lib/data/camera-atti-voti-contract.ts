import { z } from "zod";

const CAMERA_VOTE_CODES = ["F", "C", "A", "N", "V"] as const;
const CAMERA_VOTE_CODE_SET = new Set<string>(CAMERA_VOTE_CODES);

const isoDateTime = z.string().datetime({ offset: true });
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const sha256 = z.string().regex(/^[0-9a-f]{64}$/u);

const actId = z.string().regex(/^ac19_\d+(?:-[A-Za-z]+)?$/u);
const deputyId = z.string().regex(/^d\d+_19$/u);
const voteId = z.string().regex(/^vs19_\d+_\d+$/u);
const sessionId = z.string().regex(/^s19_\d+$/u);
const voteCode = z.enum(CAMERA_VOTE_CODES);

const initiativeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("parliamentary"), label: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("government"), label: z.string().min(1) }).strict(),
]);

const proposerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("deputy"), deputyId }).strict(),
  z.object({ kind: z.literal("government"), label: z.literal("Governo") }).strict(),
]);

const governmentSchema = z
  .object({
    id: z.string().regex(/^g\d+$/u),
    label: z.string().min(1),
    uri: z.string().url(),
  })
  .strict();

const iterEntrySchema = z
  .object({
    state: z.string().min(1),
    date: isoDate,
  })
  .strict();

const actSchema = z
  .object({
    id: actId,
    number: z.string().regex(/^\d+(?:-[A-Za-z]+)?$/u),
    baseNumber: z.number().int().positive(),
    uri: z.string().url(),
    natureId: z.enum([
      "proposta_legge_ordinaria",
      "proposta_legge_costituzionale",
      "disegno_legge_ordinario",
      "disegno_legge_costituzionale",
    ]),
    title: z.string().min(1),
    presentedDate: isoDate.nullable(),
    initiative: initiativeSchema,
    proposer: proposerSchema,
    responsibleGovernment: governmentSchema.nullable(),
    coSignerIds: z.array(deputyId),
    iter: z.array(iterEntrySchema),
    currentState: iterEntrySchema.nullable(),
    outcomeClass: z.string().min(1).nullable(),
    finalVoteIds: z.array(voteId),
    officialPage: z.string().url(),
  })
  .strict();

export type CameraAct = z.infer<typeof actSchema>;

const finalVoteHeaderSchema = z
  .object({
    id: voteId,
    uri: z.string().url(),
    actId,
    label: z.string().min(1),
    sessionId,
    date: isoDate,
    favorevoli: z.number().int().nonnegative(),
    contrari: z.number().int().nonnegative(),
    astenuti: z.number().int().nonnegative(),
    presenti: z.number().int().nonnegative(),
    votanti: z.number().int().nonnegative(),
    maggioranza: z.number().int().nonnegative(),
    approved: z.boolean(),
    confidenceVote: z.boolean(),
    secret: z.boolean(),
  })
  .strict();

const finalVoteSchema = finalVoteHeaderSchema
  .extend({
    votes: z.record(z.string().regex(/^\d+$/u), voteCode),
  })
  .strict();

export type CameraFinalVote = z.infer<typeof finalVoteSchema>;

const pagedResponseSchema = z
  .object({
    pages: z.number().int().positive(),
    rows: z.number().int().positive(),
    bytes: z.number().int().positive(),
    sha256,
  })
  .strict();

const cameraAttiVotiBaseObjectSchema = z
  .object({
    schemaVersion: z.literal(2),
    chamber: z.literal("camera"),
    legislature: z
      .object({
        number: z.literal(19),
        id: z.literal("repubblica_19"),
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
            acts: pagedResponseSchema,
            coSigners: pagedResponseSchema,
            iterStates: pagedResponseSchema,
            finalVotes: pagedResponseSchema,
            nominalVotes: z
              .object({
                count: z.number().int().positive(),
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
        actsByInitiative: z
          .object({
            parliamentary: z.number().int().nonnegative(),
            government: z.number().int().nonnegative(),
          })
          .strict(),
        actsByNature: z.record(z.string(), z.number().int().positive()),
        signatures: z.number().int().nonnegative(),
        coSignersNotDeputyXix: z.number().int().nonnegative(),
        actsWithoutIterState: z.number().int().nonnegative(),
        finalVotes: z.number().int().nonnegative(),
        finalVotesObserved: z.number().int().nonnegative(),
        finalVotesExcluded: z.number().int().nonnegative(),
        nominalVotes: z.number().int().nonnegative(),
        secretFinalVotes: z.number().int().nonnegative(),
        deputiesAsFirstSigner: z.number().int().nonnegative(),
        deputiesAsCoSigner: z.number().int().nonnegative(),
        actsByOutcomeClass: z.record(z.string(), z.number().int().positive()),
      })
      .strict(),
    acts: z.array(actSchema).min(1),
    caveats: z.array(z.string().min(1)).min(5),
  })
  .strict();

function checkCameraAttiVotiInvariants(
  value: CameraAttiVotiSnapshot,
  onIssue: (message: string, path: (string | number)[]) => void,
): void {
  if (value.coverage.acts !== value.acts.length) {
    onIssue("coverage.acts", ["coverage", "acts"]);
  }
  if (value.coverage.finalVotes !== value.finalVotes.length) {
    onIssue("coverage.finalVotes", ["coverage", "finalVotes"]);
  }
  const voteActById = new Map(value.finalVotes.map((vote) => [vote.id, vote.actId]));
  if (voteActById.size !== value.finalVotes.length) {
    onIssue("votazione duplicata", ["finalVotes"]);
  }
  const actIds = new Set<string>();
  const linkedVoteIds = new Set<string>();
  for (const [index, act] of value.acts.entries()) {
    if (actIds.has(act.id)) {
      onIssue("atto duplicato", ["acts", index, "id"]);
    }
    actIds.add(act.id);
    for (const linked of act.finalVoteIds) {
      if (!voteActById.has(linked)) {
        onIssue("finalVoteId irrisolto", ["acts", index, "finalVoteIds"]);
      } else if (voteActById.get(linked) !== act.id || linkedVoteIds.has(linked)) {
        onIssue("finalVoteId attribuito a un altro atto o ripetuto", ["acts", index, "finalVoteIds"]);
      }
      linkedVoteIds.add(linked);
    }
    const coSigners = new Set(act.coSignerIds);
    if (
      coSigners.size !== act.coSignerIds.length ||
      (act.proposer.kind === "deputy" && coSigners.has(act.proposer.deputyId))
    ) {
      onIssue("coSignerIds incoerenti", ["acts", index, "coSignerIds"]);
    }
    if (
      (act.initiative.kind === "parliamentary" &&
        (act.proposer.kind !== "deputy" || act.responsibleGovernment !== null)) ||
      (act.initiative.kind === "government" &&
        act.proposer.kind !== "government")
    ) {
      onIssue("iniziativa, proponente e Governo responsabile incoerenti", ["acts", index]);
    }
  }
  for (const [index, vote] of value.finalVotes.entries()) {
    if (!actIds.has(vote.actId)) {
      onIssue("actId irrisolto", ["finalVotes", index, "actId"]);
    }
    let f = 0;
    let c = 0;
    let a = 0;
    let hasV = false;
    for (const key in vote.votes) {
      if (!Object.hasOwn(vote.votes, key)) continue;
      const code = vote.votes[key];
      if (code === "F") f += 1;
      else if (code === "C") c += 1;
      else if (code === "A") a += 1;
      else if (code === "V") hasV = true;
    }
    if (f !== vote.favorevoli || c !== vote.contrari || a !== vote.astenuti) {
      onIssue("conteggi nominali non riconciliati", ["finalVotes", index, "votes"]);
    }
    if (vote.favorevoli + vote.contrari !== vote.votanti) {
      onIssue("votanti != favorevoli+contrari", ["finalVotes", index, "votanti"]);
    }
    if (vote.favorevoli + vote.contrari + vote.astenuti !== vote.presenti) {
      onIssue("presenti != favorevoli+contrari+astenuti", ["finalVotes", index, "presenti"]);
    }
    if (vote.approved !== (vote.favorevoli > vote.maggioranza)) {
      onIssue("approvato incoerente", ["finalVotes", index, "approved"]);
    }
    if (vote.secret !== hasV) {
      onIssue("flag secret incoerente", ["finalVotes", index, "secret"]);
    }
  }
  for (const [index, vote] of value.finalVotes.entries()) {
    if (!linkedVoteIds.has(vote.id)) {
      onIssue("votazione non referenziata da alcun atto", ["finalVotes", index, "id"]);
    }
  }
  let parliamentary = 0;
  let government = 0;
  for (const act of value.acts) {
    if (act.initiative.kind === "parliamentary") parliamentary += 1;
    else government += 1;
  }
  if (
    value.coverage.actsByInitiative.parliamentary !== parliamentary ||
    value.coverage.actsByInitiative.government !== government
  ) {
    onIssue("coverage.actsByInitiative", ["coverage", "actsByInitiative"]);
  }
  if (
    value.coverage.finalVotesObserved !==
    value.coverage.finalVotes + value.coverage.finalVotesExcluded
  ) {
    onIssue("coverage votazioni finali non riconciliata", ["coverage", "finalVotesObserved"]);
  }
}

export const cameraAttiVotiSnapshotSchema = z
  .object({
    schemaVersion: cameraAttiVotiBaseObjectSchema.shape.schemaVersion,
    chamber: cameraAttiVotiBaseObjectSchema.shape.chamber,
    legislature: cameraAttiVotiBaseObjectSchema.shape.legislature,
    period: cameraAttiVotiBaseObjectSchema.shape.period,
    soldi: cameraAttiVotiBaseObjectSchema.shape.soldi,
    provenance: cameraAttiVotiBaseObjectSchema.shape.provenance,
    outcomeClasses: cameraAttiVotiBaseObjectSchema.shape.outcomeClasses,
    coverage: cameraAttiVotiBaseObjectSchema.shape.coverage,
    acts: cameraAttiVotiBaseObjectSchema.shape.acts,
    finalVotes: z.array(finalVoteSchema).min(1),
    caveats: cameraAttiVotiBaseObjectSchema.shape.caveats,
  })
  .strict()
  .superRefine((value, ctx) => {
    checkCameraAttiVotiInvariants(value, (message, path) => {
      ctx.addIssue({ code: "custom", message, path });
    });
  });

export type CameraAttiVotiSnapshot = z.infer<typeof cameraAttiVotiSnapshotSchema>;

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
 * vote metadata while scanning the ~200k nominal vote entries in a single pass
 * without per-entry Zod closure overhead. Produces byte-identical output to
 * `cameraAttiVotiSnapshotSchema.parse`.
 */
export function parseCameraAttiVotiSnapshot(raw: unknown): CameraAttiVotiSnapshot {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return cameraAttiVotiSnapshotSchema.parse(raw);
  }
  const rec = raw as Record<string, unknown>;
  if (!Object.hasOwn(rec, "finalVotes") || !Array.isArray(rec.finalVotes) || rec.finalVotes.length === 0) {
    return cameraAttiVotiSnapshotSchema.parse(raw);
  }
  const { finalVotes: rawFinalVotes, ...rest } = rec;
  const parsedBase = cameraAttiVotiBaseObjectSchema.parse(rest);
  const finalVotes = new Array<CameraFinalVote>(rawFinalVotes.length);
  for (let i = 0; i < rawFinalVotes.length; i += 1) {
    const rawVote = rawFinalVotes[i];
    if (!rawVote || typeof rawVote !== "object" || Array.isArray(rawVote) || !Object.hasOwn(rawVote, "votes")) {
      return cameraAttiVotiSnapshotSchema.parse(raw);
    }
    const { votes: rawVotes, ...voteHeaderRaw } = rawVote as Record<string, unknown>;
    const header = finalVoteHeaderSchema.parse(voteHeaderRaw);
    if (!rawVotes || typeof rawVotes !== "object" || Array.isArray(rawVotes)) {
      return cameraAttiVotiSnapshotSchema.parse(raw);
    }
    const votesRec = rawVotes as Record<string, unknown>;
    const votesOut: Record<string, (typeof CAMERA_VOTE_CODES)[number]> = {};
    for (const key in votesRec) {
      if (!Object.hasOwn(votesRec, key)) continue;
      const val = votesRec[key];
      if (!isAsciiDigits(key) || typeof val !== "string" || !CAMERA_VOTE_CODE_SET.has(val)) {
        return cameraAttiVotiSnapshotSchema.parse(raw);
      }
      votesOut[key] = val as (typeof CAMERA_VOTE_CODES)[number];
    }
    finalVotes[i] = { ...header, votes: votesOut };
  }
  const snapshot: CameraAttiVotiSnapshot = {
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
  checkCameraAttiVotiInvariants(snapshot, (message, path) => {
    issues.push({ code: "custom", message, path });
  });
  if (issues.length > 0) throw new z.ZodError(issues);
  return snapshot;
}
