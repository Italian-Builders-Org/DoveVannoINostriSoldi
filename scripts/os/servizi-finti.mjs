/** One local server that stands in for GitHub, for the mail service and for Google's push service. It also calls the site back, as GitHub does. */
import { createECDH, createHmac, createPublicKey, randomBytes, verify } from "node:crypto";
import { createServer } from "node:http";
import ece from "http_ece";

export async function startFakeServices({ repository, siteUrl, webhookSecret }) {
  const state = { mails: [], issues: new Map(), comments: new Map(), nextNumber: 100, nextComment: 9_000, fail: null, webhooks: [], phones: new Map(), pushes: [] };
  const users = { "app-token": { login: "dvns-os[bot]", id: 1, type: "Bot" } };

  async function deliver(kind, payload, secret = webhookSecret) {
    const body = JSON.stringify({ repository: { full_name: repository }, ...payload });
    const response = await fetch(`${siteUrl}/api/forum/github`, {
      method: "POST", body,
      headers: {
        "content-type": "application/json", "x-github-event": kind,
        "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`,
      },
    });
    state.webhooks.push(response.status);
    return response.status;
  }
  const publicIssue = (issue) => ({ ...issue, comments: [...state.comments.values()].filter((c) => c.issue === issue.number).length });
  const addIssue = (fields) => {
    const number = state.nextNumber++;
    const issue = { number, state: "open", created_at: new Date().toISOString(), labels: [], body: "", ...fields };
    state.issues.set(number, issue);
    return issue;
  };
  const addComment = (issue, fields) => {
    const comment = { id: state.nextComment++, issue, created_at: new Date().toISOString(), ...fields };
    state.comments.set(comment.id, comment);
    return comment;
  };

  function gitHub(method, path, query, token, body) {
    if (path === "/app/installations/2/access_tokens") return [201, { token: "app-token", expires_at: new Date(Date.now() + 3_600_000).toISOString() }];
    const user = users[token];
    if (!user) return [401, { message: "Bad credentials" }];
    // GitHub accepts any capitalization of the repository name.
    const local = path.toLowerCase().replace(`/repos/${repository}`, "");
    if (local === "/issues" && method === "GET") {
      const all = [...state.issues.values()].filter((issue) => query.get("state") === "all" || issue.state === "open");
      return [200, Number(query.get("page") ?? 1) === 1 ? all.map(publicIssue) : []];
    }
    if (local === "/issues" && method === "POST") {
      const issue = addIssue({ title: body.title, body: body.body, labels: body.labels.map((name) => ({ name })), user });
      void deliver("issues", { action: "opened", issue: publicIssue(issue) });
      return [201, issue];
    }
    const thread = /^\/issues\/(\d+)\/comments$/u.exec(local);
    if (thread && method === "GET") return [200, [...state.comments.values()].filter((c) => c.issue === Number(thread[1]))];
    if (thread && method === "POST") {
      const comment = addComment(Number(thread[1]), { body: body.body, user });
      if (!state.fail) void deliver("issue_comment", { action: "created", issue: publicIssue(state.issues.get(comment.issue)), comment });
      return [201, comment];
    }
    const one = /^\/issues\/(\d+)$/u.exec(local);
    if (one && method === "GET") return state.issues.has(Number(one[1])) ? [200, publicIssue(state.issues.get(Number(one[1])))] : [404, {}];
    if (one && method === "PATCH") {
      const issue = Object.assign(state.issues.get(Number(one[1])), body);
      void deliver("issues", { action: "edited", issue: publicIssue(issue) });
      return [200, issue];
    }
    const gone = /^\/issues\/comments\/(\d+)$/u.exec(local);
    if (gone && method === "DELETE") return state.comments.delete(Number(gone[1])) ? [204, null] : [404, {}];
    return [404, { message: `Non previsto: ${method} ${local}` }];
  }

  /** A browser that has turned the notices on: only it can read them. */
  const addPhone = () => {
    const keys = createECDH("prime256v1");
    const phone = { path: `/fcm/send/${randomBytes(12).toString("hex")}`, p256dh: keys.generateKeys("base64url"), auth: randomBytes(16).toString("base64url"), keys, gone: false };
    phone.address = `https://fcm.googleapis.com${phone.path}`;
    state.phones.set(phone.path, phone);
    return phone;
  };
  function push(path, headers, body) {
    const phone = state.phones.get(path);
    if (!phone) return 404;
    if (phone.gone) return 410;
    const [, token, key] = /^vapid t=([^,]+), ?k=(.+)$/u.exec(headers.authorization ?? "") ?? [];
    const [head, claims, signature] = (token ?? "").split(".");
    const point = Buffer.from(key ?? "", "base64url");
    const publicKey = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") } });
    const signed = verify("sha256", Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"));
    if (!signed || JSON.parse(Buffer.from(claims, "base64url")).aud !== "https://fcm.googleapis.com" || (phone.key && phone.key !== key)) return 403;
    const text = ece.decrypt(body, { version: "aes128gcm", privateKey: phone.keys, authSecret: phone.auth }).toString();
    state.pushes.push({ phone, ...JSON.parse(text) });
    return 201;
  }

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    const [, host, ...rest] = url.pathname.split("/");
    const path = `/${rest.join("/")}`;
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const raw = Buffer.concat(chunks);
    if (host === "fcm.googleapis.com") {
      response.writeHead(push(path, request.headers, raw));
      return void response.end();
    }
    const body = raw.length ? JSON.parse(raw.toString()) : null;
    let status = 404, data = {};
    if (host === "api.resend.com") {
      state.mails.push(body);
      [status, data] = [200, { id: "finta" }];
    } else if (host === "api.github.com") {
      const token = (request.headers.authorization ?? "").replace("Bearer ", "");
      // "prima" refuses before doing anything, "dopo" does the work and then loses the answer.
      if (state.fail === "prima" && !path.startsWith("/app/")) [status, data] = [502, {}];
      else [status, data] = gitHub(request.method, path, url.searchParams, token, body);
      if (state.fail === "dopo" && request.method === "POST" && !path.startsWith("/app/")) [status, data] = [502, {}];
    }
    response.writeHead(status, { "content-type": "application/json" });
    response.end(status === 204 ? undefined : JSON.stringify(data));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { state, addPhone, deliver, addIssue, addComment, publicIssue, url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }) };
}
