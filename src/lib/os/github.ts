import "server-only";
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { z } from "zod";
import { commentBody, issueBody, marker, readMarker, topicOf } from "@/lib/os/github-text";
import { discussionPath, picturePath } from "@/lib/os/model";
import { osOrigin, outsideOrigin } from "@/lib/os/outside";
import { store, type GitHubJob } from "@/lib/os/store";
import { readGitHubAppConfig, signAppJwt } from "@/lib/report/github";
import { REPO_URL } from "@/lib/site";

/**
 * Both directions of the link with the GitHub issues. It uses the App already
 * installed for `/api/segnalazioni`, plus the user authorization of that same
 * App: https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app
 */
export const REPO = new URL(REPO_URL).pathname.slice(1);
const LABEL = "DVNS OS";
const TIMEOUT_MS = 8_000;

const setting = (name: string) => (process.env[name] ?? "").trim();
/** Signs our marks and encrypts the tokens of the linked accounts. */
export const osSecret = () => {
  const value = setting("DVNS_OS_SECRET");
  return value.length >= 32 ? value : null;
};
export const gitHubReady = () => readGitHubAppConfig() !== null && osSecret() !== null;
const oauthApp = () => {
  const id = setting("DVNS_OS_GITHUB_CLIENT_ID");
  const secret = setting("DVNS_OS_GITHUB_CLIENT_SECRET");
  return id && secret && osSecret() ? { id, secret } : null;
};
export const gitHubLinkReady = () => oauthApp() !== null;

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
        accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "DVNS-OS",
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

// Tokens ---------------------------------------------------------------------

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

const cipherKey = (secret: string) => Buffer.from(hkdfSync("sha256", secret, "dvns-os", "token-github", 32));
export function sealToken(secret: string, value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cipherKey(secret), iv);
  const sealed = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString("base64url");
}
export function openToken(secret: string, value: string): string | null {
  try {
    const data = Buffer.from(value, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", cipherKey(secret), data.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

const tokenReply = z.object({
  access_token: z.string().min(1), refresh_token: z.string().min(1).optional(), expires_in: z.number().positive().optional(),
});
async function exchange(params: Record<string, string>) {
  const app = oauthApp();
  if (!app) throw new GitHubError("Collegamento GitHub non configurato", null);
  let response: Response;
  try {
    response = await fetch(`${outsideOrigin("https://github.com")}/login/oauth/access_token`, {
      method: "POST", headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({ client_id: app.id, client_secret: app.secret, ...params }),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new GitHubError("GitHub non raggiungibile", null);
  }
  const reply = expect(tokenReply, { status: response.status, data: await response.json().catch(() => null) }, "Collegamento account");
  return {
    token: reply.access_token, refresh: reply.refresh_token ?? null,
    expires: reply.expires_in ? new Date(Date.now() + reply.expires_in * 1_000).toISOString() : null,
  };
}

/** Token of a linked person, or null: then the App writes in its own name. */
async function personToken(member: string | null | undefined): Promise<string | null> {
  const secret = osSecret();
  if (!member || !secret) return null;
  const saved = await store.gitHubToken(member);
  if (!saved) return null;
  if (!saved.scade || Date.parse(saved.scade) - 60_000 > Date.now()) return openToken(secret, saved.token);
  const refresh = saved.rinnovo && openToken(secret, saved.rinnovo);
  if (!refresh) return null;
  try {
    const fresh = await exchange({ grant_type: "refresh_token", refresh_token: refresh });
    await store.updateGitHubToken(member, sealToken(secret, fresh.token), fresh.refresh && sealToken(secret, fresh.refresh), fresh.expires);
    return fresh.token;
  } catch {
    return null;
  }
}

// Linking an account ----------------------------------------------------------

export const callbackUrl = () => `${osOrigin()}/api/os/github/ritorno`;
export function authorizeUrl(state: string, verifier: string): string | null {
  const app = oauthApp();
  if (!app) return null;
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return `${outsideOrigin("https://github.com")}/login/oauth/authorize?${new URLSearchParams({
    client_id: app.id, redirect_uri: callbackUrl(), state, code_challenge: challenge, code_challenge_method: "S256",
  })}`;
}
export async function linkAccount(session: string, code: string, verifier: string): Promise<void> {
  const secret = osSecret();
  if (!secret) throw new GitHubError("Collegamento GitHub non configurato", null);
  const granted = await exchange({ code, code_verifier: verifier, redirect_uri: callbackUrl() });
  const person = expect(z.object({ id: z.number().int().positive(), login: z.string().min(1).max(60) }),
    await request(granted.token, "GET", "/user"), "Lettura account");
  await store.linkGitHub(session, {
    id: person.id, login: person.login, token: sealToken(secret, granted.token),
    refresh: granted.refresh && sealToken(secret, granted.refresh), expires: granted.expires,
  });
}

// From DVNS OS to GitHub -------------------------------------------------------

const created = z.object({ number: z.number().int().positive() });
const createdComment = z.object({ id: z.number().int().positive() });

/** A refusal from a person's account falls back to the next one; a timeout does not, or the text could go out twice. */
async function writeAs<T>(tokens: readonly (() => Promise<string | null>)[], write: (token: string, index: number) => Promise<T>): Promise<T> {
  let last: unknown = null;
  for (const [index, read] of tokens.entries()) {
    const token = await read();
    if (!token) continue;
    try {
      return await write(token, index);
    } catch (error) {
      if (!(error instanceof GitHubError) || ![401, 403, 404, 422].includes(error.status ?? 0)) throw error;
      last = error;
    }
  }
  throw last ?? new GitHubError("Nessun account GitHub disponibile", null);
}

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
    return writeAs([() => personToken(job.autoreId), () => personToken(job.decisoDa), botToken], async (token, index) =>
      expect(created, await request(token, "POST", `/repos/${REPO}/issues`, {
        title: job.titolo, labels: [LABEL], body: issueBody({ text: job.testo, author: job.autore, own: index === 0, links, mark }),
      }), "Apertura issue").number);
  }
  if (job.tipo === "commenta") {
    if (job.tentativi > 0) {
      const recent = expect(z.array(z.object({ id: z.number().int(), body: z.string().nullable() })),
        await request(await botToken(), "GET", `/repos/${REPO}/issues/${job.numero}/comments?${new URLSearchParams({ since, per_page: "100" })}`), "Lettura commenti");
      const found = recent.find((comment) => readMarker(secret, "c", comment.body ?? "") === job.id);
      if (found) return found.id;
    }
    const mark = marker(secret, "c", job.id);
    return writeAs([() => personToken(job.autoreId), botToken], async (token, index) =>
      expect(createdComment, await request(token, "POST", `/repos/${REPO}/issues/${job.numero}/comments`, {
        body: commentBody({ text: job.testo, author: job.autore, own: index === 0, links, mark, parent: job.padre ?? null }),
      }), "Commento").id);
  }
  const reply = job.tipo === "chiudi"
    ? await request(await botToken(), "PATCH", `/repos/${REPO}/issues/${job.numero}`, {
      title: "Discussione rimossa", body: "Questa discussione è stata rimossa da DVNS OS.", state: "closed", state_reason: "not_planned",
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

// From GitHub to DVNS OS -------------------------------------------------------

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

export async function receiveIssue(issue: Issue, secret: string): Promise<void> {
  if (issue.pull_request) return;
  const body = issue.body ?? "";
  await store.issueArrived({
    numero: issue.number, titolo: cut(issue.title.trim() || `Issue ${issue.number}`, 300), testo: cut(body, 69_000),
    argomento: topicOf(issue.title, issue.labels), autore: issue.user.login, autoreId: issue.user.id,
    aperta: issue.state !== "closed", creata: issue.created_at, nostra: readMarker(secret, "d", body),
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

/** First load, or repair after missed messages: open issues with their comments. Can be repeated. */
export async function importOpenIssues(): Promise<number> {
  const secret = osSecret();
  if (!secret || !gitHubReady()) throw new GitHubError("App GitHub non configurata", null);
  const token = await botToken();
  let count = 0;
  for (let page = 1; page <= 10; page += 1) {
    const issues = expect(z.array(issueSchema),
      await request(token, "GET", `/repos/${REPO}/issues?state=open&sort=created&direction=asc&per_page=100&page=${page}`), "Lettura issue");
    for (const issue of issues.filter((entry) => !entry.pull_request)) {
      await receiveIssue(issue, secret);
      for (let from = 1; from <= 5 && (issue.comments ?? 0) > (from - 1) * 100; from += 1) {
        const comments = expect(z.array(commentSchema),
          await request(token, "GET", `/repos/${REPO}/issues/${issue.number}/comments?per_page=100&page=${from}`), "Lettura commenti");
        for (const comment of comments) await receiveComment(issue.number, comment, secret);
      }
      count += 1;
    }
    if (issues.length < 100) break;
  }
  return count;
}
