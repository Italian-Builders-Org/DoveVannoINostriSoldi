import assert from "node:assert/strict";
import test from "node:test";
import { parseHTML } from "linkedom";
import {
  ensureBoardHtml,
  plainTextFromHtml,
  sanitizeBoardHtml,
} from "../src/lib/boards/board-html.ts";

test("sanitizeBoardHtml drops script content in DOM walk", () => {
  const dirty = '<p>ok<script>alert(1)</script><script>more</script></p>';
  const clean = sanitizeBoardHtml(dirty);
  assert.match(clean, /ok/);
  assert.doesNotMatch(clean, /script|alert/i);
});

test("sanitizeBoardHtml strips scripts and keeps safe inline styles", () => {
  const dirty =
    '<p style="color: #b42332; font-size: 1.2rem" onclick="alert(1)">Ciao <script>x()</script><em>mondo</em></p>';
  const clean = sanitizeBoardHtml(dirty);
  assert.match(clean, /<p style="color: #b42332; font-size: 1.2rem">/);
  assert.match(clean, /<em>mondo<\/em>/);
  assert.doesNotMatch(clean, /script|onclick/i);
});

test("ensureBoardHtml wraps plain text and preserves HTML", () => {
  assert.equal(ensureBoardHtml("Solo testo"), "<p>Solo testo</p>");
  assert.equal(
    ensureBoardHtml('<p style="font-size: 1rem">Già HTML</p>'),
    '<p style="font-size: 1rem">Già HTML</p>',
  );
  assert.equal(plainTextFromHtml("<p>Titolo <strong>forte</strong></p>"), "Titolo forte");
});

test("sanitizeBoardHtml neutralizes quote breakout in style attributes", () => {
  const dirty = '<span style=\'color:red" onmouseover="alert(1)\'>x</span>';
  const clean = sanitizeBoardHtml(dirty);
  const { document } = parseHTML(`<div>${clean}</div>`);
  const span = document.querySelector("span");
  assert.equal(span?.hasAttribute("onmouseover"), false);
  assert.equal(span?.getAttribute("style"), 'color: red" onmouseover="alert(1)');
  assert.equal(span?.textContent, "x");
});

test("sanitizeBoardHtml escapes decoded markup in text nodes", () => {
  const clean = sanitizeBoardHtml("<p>&lt;img src=x onerror=alert(1)&gt;</p>");
  assert.equal(clean, "<p>&lt;img src=x onerror=alert(1)&gt;</p>");
});

test("sanitizeBoardHtml keeps font conversion inside the allowed style boundary", () => {
  const clean = sanitizeBoardHtml('<font color="red;background-image:url(https://evil.example/x)">x</font>');
  assert.doesNotMatch(clean, /background-image|url\(/i);
  assert.match(clean, /color: red/);
});

test("tagless sanitized notes remain unambiguous HTML when reopened", () => {
  const saved = sanitizeBoardHtml("R&D < 5");
  assert.equal(saved, "<p>R&amp;D &lt; 5</p>");
  assert.equal(ensureBoardHtml(saved), saved);
});
