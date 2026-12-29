import "server-only";
import { z } from "zod";
import { commentBody, issueBody, marker, readMarker, topicsOf } from "@/lib/os/github-text";
import { discussionPath, picturePath } from "@/lib/os/model";
import { osOrigin, outsideOrigin } from "@/lib/os/outside";
import { topicList } from "@/lib/os/public";
import { store, type GitHubJob } from "@/lib/os/store";
import { readGitHubAppConfig, signAppJwt } from "@/lib/report/github";
import { REPO_URL } from "@/lib/site";

/**
 * Both directions of the link with the GitHub issues. It uses the App already
 * installed for `/api/segnalazioni`. Everything is written by the
 * App itself, with the name of the person in the text: https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app
 */
export const REPO = new URL(REPO_URL).pathname.slice(1);
const LABEL = "DVNS Forum";
const TIMEOUT_MS = 8_000;

const setting = (name: string) => (process.env[name] ?? "").trim();
/** Signs our marks. */
export const osSecret = () => {
  const value = setting("DVNS_OS_SECRET");
  return value.length >= 32 ? value : null;
};
export const gitHubReady = () => readGitHubAppConfig() !== null && osSecret() !== null;

/** Its messages carry only the step and the status: they can go to the logs and to administrators. */
export class GitHubError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null) {
    super(message);
    this.status = status;
  }
}

async function request(token: string, method: string, path: string, body?: unknown): Promise<{ status: number; data: unknown }> {
  let response: Response;
  try {
    response = await fetch(`${outsideOrigin("https://api.github.com")}${path}`, {
      method,
      headers: {
        accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "DVNS-Forum",
        authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new GitHubError("GitHub non raggiungibile", null);
  }
  const data: unknown = response.status === 204 ? null : await response.json().catch(() => null);
  return { status: response.status, data };
}

function expect<T>(schema: z.ZodType<T>, reply: { status: number; data: unknown }, what: string): T {
  if (reply.status < 200 || reply.status > 299) throw new GitHubError(`${what}: GitHub ha risposto ${reply.status}`, reply.status);
  const parsed = schema.safeParse(reply.data);
  if (!parsed.success) throw new GitHubError(`${what}: risposta di GitHub inattesa`, null);
  return parsed.data;
}

let appToken: { token: string; expires: number } | null = null;
async function botToken(): Promise<string> {
  if (appToken && appToken.expires - 60_000 > Date.now()) return appToken.token;
  const config = readGitHubAppConfig();
  if (!config) throw new GitHubError("App GitHub non configurata", null);
  const reply = await request(signAppJwt(config, Date.now()), "POST", `/app/installations/${config.installationId}/access_tokens`, {
    repositories: [REPO.split("/")[1]], permissions: { issues: "write" },
  });
  const { token, expires_at } = expect(z.object({ token: z.string().min(1), expires_at: z.iso.datetime() }), reply, "Accesso dell'app");
  appToken = { token, expires: Date.parse(expires_at) };
  return token;
}

// From DVNS Forum to GitHub -------------------------------------------------------

const created = z.object({ number: z.number().int().positive() });
const createdComment = z.object({ id: z.number().int().positive() });

async function perform(job: GitHubJob, secret: string): Promise<number> {
  const links = {
    page: osOrigin() + discussionPath(job.discussione, job.tipo === "commenta" ? job.id : undefined),
    picture: job.immagine ? osOrigin() + picturePath(job.immagine.id) : null,
    pictureNote: job.immagine?.descrizione ?? "",
  };
  const since = new Date(Date.parse(job.creato) - 60_000).toISOString();
  if (job.tipo === "apri") {
    if (job.tentativi > 0) {
      // An earlier attempt may have reached GitHub without us knowing.
      const recent = expect(z.array(z.object({ number: z.number().int(), body: z.string().nullable() })),
        await request(await botToken(), "GET", `/repos/${REPO}/issues?${new URLSearchParams({ state: "all", since, sort: "created", direction: "desc", per_page: "100" })}`), "Lettura issue");
      const found = recent.find((issue) => readMarker(secret, "d", issue.body ?? "") === job.id);
      if (found) return found.number;
    }
    const mark = marker(secret, "d", job.id);
    return expect(created, await request(await botToken(), "POST", `/repos/${REPO}/issues`, {
        title: job.titolo, labels: [LABEL], body: issueBody({ text: job.testo, author: job.autore, links, mark }),
      }), "Apertura issue").number;
  }
  if (job.tipo === "commenta") {
    if (job.tentativi > 0) {
      const recent = expect(z.array(z.object({ id: z.number().int(), body: z.string().nullable() })),
        await request(await botToken(), "GET", `/repos/${REPO}/issues/${job.numero}/comments?${new URLSearchParams({ since, per_page: "100" })}`), "Lettura commenti");
      const found = recent.find((comment) => readMarker(secret, "c", comment.body ?? "") === job.id);
      if (found) return found.id;
    }
    const mark = marker(secret, "c", job.id);
    return expect(createdComment, await request(await botToken(), "POST", `/repos/${REPO}/issues/${job.numero}/comments`, {
        body: commentBody({ text: job.testo, author: job.autore, links, mark, parent: job.padre ?? null }),
      }), "Commento").id;
  }
  const reply = job.tipo === "chiudi"
    ? await request(await botToken(), "PATCH", `/repos/${REPO}/issues/${job.numero}`, {
      title: "Discussione rimossa", body: "Questa discussione è stata rimossa da DVNS Forum.", state: "closed", state_reason: "not_planned",
    })
    : await request(await botToken(), "DELETE", `/repos/${REPO}/issues/comments/${job.commento}`);
  // Already gone is what we wanted.
  if (![404, 410].includes(reply.status)) expect(z.unknown(), reply, "Rimozione");
  return 0;
}

/** Writes on GitHub everything that is waiting. Safe to call at any time, also twice at once. */
export async function pushToGitHub(maxJobs = 12): Promise<number> {
  const secret = osSecret();
  if (!secret || !gitHubReady()) return 0;
  const deadline = Date.now() + 20_000;
  let done = 0;
  for (let i = 0; i < maxJobs && Date.now() < deadline; i += 1) {
    const job = await store.nextJob();
    if (!job) break;
    try {
      await store.jobDone(job, await perform(job, secret));
      done += 1;
    } catch (error) {
      const why = error instanceof GitHubError ? error.message : "Errore interno";
      console.error(`[dvns-os] github ${job.tipo}: ${why}`);
      await store.jobFailed(job, why);
    }
  }
  return done;
}

// From GitHub to DVNS Forum -------------------------------------------------------

const author = z.object({ login: z.string().min(1), id: z.number().int(), type: z.string().optional() }).nullable()
  .transform((user) => user ?? { login: "ghost", id: 0, type: "User" });
export const issueSchema = z.object({
  number: z.number().int().positive(), title: z.string(), body: z.string().nullable(), state: z.string(),
  created_at: z.string(), user: author, pull_request: z.unknown().optional(), comments: z.number().int().optional(),
  labels: z.array(z.union([z.string(), z.object({ name: z.string().nullish() }).transform((label) => label.name ?? "")])).default([]),
});
export type Issue = z.infer<typeof issueSchema>;
export const commentSchema = z.object({ id: z.number().int().positive(), body: z.string().nullable(), created_at: z.string(), user: author });
export type IssueComment = z.infer<typeof commentSchema>;

const cut = (value: string, max: number) => value.length > max ? `${value.slice(0, max - 1)}…` : value;

/** Returns null when the issue stays out: it is older than the forum and nobody picked it, or it was removed here. */
export async function receiveIssue(issue: Issue, secret: string, picked = false): Promise<number | null> {
  if (issue.pull_request) return null;
  const body = issue.body ?? "";
  return store.issueArrived({
    numero: issue.number, titolo: cut(issue.title.trim() || `Issue ${issue.number}`, 300), testo: cut(body, 69_000),
    argomenti: topicsOf(issue.title, issue.labels, await topicList()), autore: issue.user.login, autoreId: issue.user.id,
    aperta: issue.state !== "closed", creata: issue.created_at, nostra: readMarker(secret, "d", body), scelta: picked,
  });
}

export async function receiveComment(issue: number, comment: IssueComment, secret: string): Promise<void> {
  const body = comment.body ?? "";
  const ours = readMarker(secret, "c", body);
  // Automatic messages (deployments, checks) are not part of the conversation.
  if (ours === null && comment.user.type === "Bot") return;
  await store.commentArrived({
    numero: issue, id: comment.id, testo: cut(body, 69_000), autore: comment.user.login, autoreId: comment.user.id,
    creato: comment.created_at, nostro: ours,
  });
}

/** The administrator picks one issue, also an old one. Doing it again reads what may have been missed. */
export async function addIssue(number: number): Promise<"aggiunta" | "non_trovata" | "tolta"> {
  const secret = osSecret();
  if (!secret || !gitHubReady()) throw new GitHubError("App GitHub non configurata", null);
  const token = await botToken();
  const reply = await request(token, "GET", `/repos/${REPO}/issues/${number}`);
  if (reply.status === 404 || reply.status === 410) return "non_trovata";
  const issue = expect(issueSchema, reply, "Lettura issue");
  if (issue.pull_request) return "non_trovata";
  if (await receiveIssue(issue, secret, true) === null) return "tolta";
  for (let page = 1; page <= 5 && (issue.comments ?? 0) > (page - 1) * 100; page += 1) {
    const comments = expect(z.array(commentSchema),
      await request(token, "GET", `/repos/${REPO}/issues/${number}/comments?per_page=100&page=${page}`), "Lettura commenti");
    for (const comment of comments) await receiveComment(number, comment, secret);
  }
  return "aggiunta";
}
