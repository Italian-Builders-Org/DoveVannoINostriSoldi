import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToPipeableStream } from "react-dom/server";
import test from "node:test";
import ts from "typescript";
import "./helpers/register-ts-alias.mjs";

const moduleUrl = (source) => `data:text/javascript,${encodeURIComponent(source)}`;
const navigationUrl = moduleUrl("export const useRouter = () => ({ replace() {} }); export const useSearchParams = () => new URLSearchParams();");
const stylesUrl = moduleUrl("export default new Proxy({}, { get: (_target, name) => String(name) });");
const linkUrl = moduleUrl("export default () => null;");
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/navigation") return { url: navigationUrl, shortCircuit: true };
    if (specifier === "next/link") return { url: linkUrl, shortCircuit: true };
    if (specifier.endsWith(".module.css")) return { url: stylesUrl, shortCircuit: true };
    if (/\/src\/components\/.+\.tsx$/u.test(context.parentURL ?? "") && /^\.\/[\w-]+$/u.test(specifier)) {
      const file = ["tsx", "ts"].map((extension) => new URL(`${specifier}.${extension}`, context.parentURL)).find((url) => existsSync(url));
      if (file) return { url: file.href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (!/\/src\/components\/.+\.tsx$/u.test(url)) return nextLoad(url, context);
    return {
      format: "module", shortCircuit: true,
      source: ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
      }).outputText,
    };
  },
});
const { CorteDeiContiArchiveInteractive } = await import("../src/components/corte-dei-conti/archive-interactive.tsx");

test("the server closes the archive page without searching or declaring an outage", async () => {
  const originalFetch = globalThis.fetch;
  let searches = 0;
  globalThis.fetch = async () => { searches += 1; throw new TypeError("relative URL on the server"); };
  let html = "";
  let deadline;
  try {
    const closed = new Promise((resolve, reject) => {
      const { pipe } = renderToPipeableStream(
        createElement(CorteDeiContiArchiveInteractive, { summary: { sezioni: [], entiTipo: [] } }),
        { onShellReady: () => pipe(new Writable({
          write(chunk, _encoding, done) { html += chunk; done(); },
          final(done) { done(); resolve(true); },
        })), onError: reject },
      );
    });
    // A boundary that never settles keeps the response, and the function, open.
    const hung = new Promise((resolve) => { deadline = setTimeout(() => resolve(false), 2_000); });
    assert.equal(await Promise.race([closed, hung]), true, "la risposta del server resta aperta");
  } finally {
    clearTimeout(deadline);
    globalThis.fetch = originalFetch;
  }
  assert.equal(searches, 0);
  assert.match(html, /Caricamento…/u);
  assert.doesNotMatch(html, /non disponibile/u);
});
