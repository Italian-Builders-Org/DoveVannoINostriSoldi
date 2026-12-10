import assert from "node:assert/strict";
import test from "node:test";
import {
  ensureBoardHtml,
  paragraphHtml,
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

test("sanitizeBoardHtml keeps escaped markup as literal text and sanitizes legacy font attributes", () => {
  const escaped = "<p>&lt;b&gt;testo&lt;/b&gt; &lt;img src=x onerror=alert(1)&gt;</p>";
  const cleanEscaped = sanitizeBoardHtml(escaped);
  assert.equal(
    cleanEscaped,
    "<p>&lt;b&gt;testo&lt;/b&gt; &lt;img src=x onerror=alert(1)&gt;</p>",
  );
  assert.doesNotMatch(cleanEscaped, /<img|<b>/i);

  const fontBreakout =
    '<font color="red&quot; onmouseover=&quot;alert(1)" face="url(javascript:alert(1))" size="4">ciao</font>';
  const cleanFont = sanitizeBoardHtml(fontBreakout);
  assert.equal(cleanFont, '<span style="font-size: 1.15rem">ciao</span>');
  assert.doesNotMatch(cleanFont, /onmouseover|javascript:|url\(/i);

  const serifFont = sanitizeBoardHtml(`<font face="Georgia, 'Times New Roman', serif">ciao</font>`);
  assert.equal(
    serifFont,
    '<span style="font-family: Georgia, &#39;Times New Roman&#39;, serif">ciao</span>',
  );

  const heading = paragraphHtml(
    "Titolo",
    "font-size: 1.6rem; font-weight: 650; letter-spacing: -0.03em;",
  );
  assert.equal(
    heading,
    '<p style="font-size: 1.6rem; font-weight: 650; letter-spacing: -0.03em">Titolo</p>',
  );
});
