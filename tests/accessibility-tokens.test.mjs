import assert from "node:assert/strict";
import { glob, readFile } from "node:fs/promises";
import test from "node:test";

const css = await readFile(new URL("../src/app/design-system.css", import.meta.url), "utf8");

function token(name) {
  const match = css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, "i"));
  assert.ok(match, `token --${name} non trovato`);
  return match[1];
}

function luminance(hex) {
  const channels = hex.slice(1).match(/.{2}/g).map((value) => Number.parseInt(value, 16) / 255);
  const linear = channels.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(first, second) {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

test("secondary text token meets WCAG AA on every shared light surface", () => {
  const foreground = token("color-neutral-600");
  for (const surface of ["color-bg", "color-surface", "color-raised"]) {
    assert.ok(contrast(foreground, token(surface)) >= 4.5, `${surface} sotto 4.5:1`);
  }
});

test("primary button pair meets WCAG AA", () => {
  assert.ok(contrast(token("color-accent-700"), token("color-raised")) >= 4.5);
  assert.ok(contrast(token("color-accent-800"), token("color-raised")) >= 4.5);
  assert.match(css, /\.btn-primary\s*\{[^}]*background:\s*var\(--color-accent-700\)[^}]*color:\s*var\(--color-raised\)/s);
  assert.match(
    css,
    /\.btn-primary:hover,\s*\.btn-primary:focus-visible\s*\{[^}]*background:\s*var\(--color-accent-800\)[^}]*color:\s*var\(--color-raised\)/s,
  );
});

test("municipality summary and partial status palette pairs meet WCAG AA", () => {
  assert.ok(contrast(token("color-accent-800"), token("color-accent-100")) >= 4.5);
  assert.ok(contrast(token("color-warning"), token("color-warning-bg")) >= 4.5);
});

test("form fields keep a visible edge: 3:1 on every shared surface, light and dark", async () => {
  // WCAG 1.4.11. Fields on /territori, /comuni, /assistente and others used the divider tokens
  // (1.1:1 to 1.6:1): the edge is what tells a field from the page behind it.
  const dark = css.match(/\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/)[1];
  const darkToken = (name) => dark.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, "i"))[1];
  for (const read of [token, darkToken]) {
    for (const surface of ["color-bg", "color-surface", "color-raised"]) {
      assert.ok(contrast(read("color-neutral-400"), read(surface)) >= 3, `bordo dei campi su ${surface} sotto 3:1`);
    }
  }

  const root = new URL("../src/", import.meta.url);
  const weak = [];
  for await (const file of glob("**/*.css", { cwd: root })) {
    const source = (await readFile(new URL(file.replaceAll("\\", "/"), root), "utf8")).replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [, selector, body] of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const isField = /(^|[\s,(>])(input|select|textarea)(?![\w-])[^\s,]*\s*(,|$)|\.(inputSurface|editMessage)(:\S+)*\s*$/.test(selector.trim());
      if (isField && /border(-color)?:[^;]*(--color-divider|--color-neutral-[23]00\)(?!\))|-stroke|transparent)/.test(body)) weak.push(`${file}: ${selector.trim()}`);
    }
  }
  assert.deepEqual(weak, [], "campi con il bordo di un filetto decorativo");
});
