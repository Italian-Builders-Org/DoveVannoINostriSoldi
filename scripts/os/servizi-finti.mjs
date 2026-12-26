/** One local server that stands in for GitHub and for the mail service. It also calls the site back, as GitHub does. */
import { createHmac } from "node:crypto";
import { createServer } from "node:http";

export async function startFakeServices({ repository, siteUrl, webhookSecret }) {
  const state = { mails: [], issues: new Map(), comments: new Map(), nextNumber: 100, nextComment: 9_000, fail: null, authorizeSeen: null, webhooks: [] };
  const users = { "app-token": { login: "dvns-os[bot]", id: 1, type: "Bot" }, "bruna-token": { login: "bruna-dev", id: 77, type: "User" } };

  async function deliver(kind, payload, secret = webhookSecret) {
    const body = JSON.stringify({ repository: { full_name: repository }, ...payload });
    const response = await fetch(`${siteUrl}/api/os/github`, {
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
    if (path === "/user") return [200, user];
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
    if (one && method === "PATCH") {
      const issue = Object.assign(state.issues.get(Number(one[1])), body);
      void deliver("issues", { action: "edited", issue: publicIssue(issue) });
      return [200, issue];
    }
    const gone = /^\/issues\/comments\/(\d+)$/u.exec(local);
    if (gone && method === "DELETE") return state.comments.delete(Number(gone[1])) ? [204, null] : [404, {}];
    return [404, { message: `Non previsto: ${method} ${local}` }];
  }

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    const [, host, ...rest] = url.pathname.split("/");
    const path = `/${rest.join("/")}`;
    let text = "";
    for await (const chunk of request) text += chunk;
    const body = text ? JSON.parse(text) : null;
    let status = 404, data = {};
    if (host === "api.resend.com") {
      state.mails.push(body);
      [status, data] = [200, { id: "finta" }];
    } else if (host === "github.com" && path === "/login/oauth/authorize") {
      state.authorizeSeen = Object.fromEntries(url.searchParams);
      response.writeHead(302, { location: `${url.searchParams.get("redirect_uri")}?code=codice-bruna&state=${encodeURIComponent(url.searchParams.get("state"))}` });
      return response.end();
    } else if (host === "github.com" && path === "/login/oauth/access_token") {
      [status, data] = body.code === "codice-bruna" && body.code_verifier ? [200, { access_token: "bruna-token" }] : [200, { error: "bad_verification_code" }];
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
  return { state, deliver, addIssue, addComment, publicIssue, url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }) };
}
