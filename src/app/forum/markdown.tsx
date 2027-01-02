import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { insidePath, mentionPattern } from "@/lib/os/links";
import { profilePath } from "@/lib/os/model";
import { REPO_URL } from "@/lib/site";

/**
 * Small Markdown reader for texts written here and on GitHub. It only builds
 * React elements, so nothing people write can become HTML, and it never loads
 * pictures from other sites: they become links.
 */
const INLINE = /(`+)([\s\S]*?[^`])\1(?!`)|!\[([^\]\n]*)\]\((\S+?)(?:\s+"[^"\n]*")?\)|\[([^\]\n]+)\]\((\S+?)(?:\s+"[^"\n]*")?\)|(https?:\/\/[^\s<>()[\]`"]+(?:\([^\s<>()]*\)[^\s<>()[\]`"]*)*)|\*\*(?=\S)([\s\S]*?\S)\*\*|__(?=\S)([\s\S]*?\S)__(?!\w)|~~(?=\S)([\s\S]*?\S)~~|\*(?=[^\s*])([^*]*?[^\s*])\*(?!\*)|(?<![\p{L}\p{N}_])_(?=[^\s_])([^_]*?[^\s_])_(?![\p{L}\p{N}_])/gu;

/** Numbers of issues are links only in the texts that come from GitHub: elsewhere "#1" is just how people write. */
const ISSUE = String.raw`(?<![\p{L}\p{N}_/&#.])#(?<issue>[1-9]\d{0,5})(?![\p{L}\p{N}_])`;
/** Built once for a page: the names that become links are those of the people in it. */
export const wordsWith = (people: readonly string[]) => new RegExp([INLINE.source, ISSUE, mentionPattern(people)].filter(Boolean).join("|"), "giu");
const NOBODY = wordsWith([]);
type Reading = Readonly<{ words: RegExp; github: boolean; inLink?: boolean }>;

function safeUrl(value: string): string | null {
  try {
    const url = new URL(value.replace(/^<|>$/gu, ""));
    return url.protocol === "https:" || url.protocol === "http:" || url.protocol === "mailto:" ? url.href : null;
  } catch {
    return null;
  }
}
/** The address of a discussion, written as people would say it. */
function shortName(href: string): string | null {
  const [, id, comment] = /^\/forum\/d\/(\d+)(#c\d+)?$/u.exec(insidePath(href) ?? "") ?? [];
  return id ? `${comment ? "commento nella " : ""}discussione ${id}` : null;
}
/** Pages of the forum open here; everything else in a new tab. */
function To({ href, children }: { href: string; children: ReactNode }) {
  const inside = insidePath(href);
  return inside
    ? <Link href={inside} prefetch={false}>{children}</Link>
    : <a href={href} target="_blank" rel="nofollow ugc noopener noreferrer">{children}</a>;
}

function inline(text: string, how: Reading, depth = 0): ReactNode {
  // Very long lines are not prose, and would make the search above slow.
  if (depth > 5 || text.length > 5_000) return text;
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(how.words)) {
    const at = match.index;
    const key = `${depth}-${at}`;
    const [whole, , code, pictureNote, pictureUrl, label, url, bare, strong, strong2, struck, em, em2] = match;
    let node: ReactNode = null;
    let taken = whole.length;
    const { persona, issue } = match.groups ?? {};
    // A link cannot hold another link.
    if (how.inLink && (pictureUrl ?? url ?? bare ?? persona ?? issue) !== undefined) node = whole;
    else if (persona !== undefined) node = <Link key={key} href={profilePath(persona)} prefetch={false}>{whole}</Link>;
    else if (issue !== undefined) node = how.github ? <To key={key} href={`${REPO_URL}/issues/${issue}`}>{whole}</To> : whole;
    else if (code !== undefined) node = <code key={key}>{code.trim()}</code>;
    else if (pictureUrl !== undefined) {
      const href = safeUrl(pictureUrl);
      node = href ? <To key={key} href={href}>Immagine{pictureNote && pictureNote.toLowerCase() !== "image" ? `: ${pictureNote}` : ""}</To> : null;
    } else if (url !== undefined) {
      const href = safeUrl(url);
      node = href ? <To key={key} href={href}>{inline(label!, { ...how, inLink: true }, depth + 1)}</To> : <Fragment key={key}>{inline(label!, how, depth + 1)}</Fragment>;
    } else if (bare !== undefined) {
      const clean = bare.replace(/[.,;:!?'*_]+$/u, "");
      const href = safeUrl(clean);
      taken = clean.length;
      node = href ? <To key={key} href={href}>{shortName(href) ?? clean}</To> : clean;
    } else if (strong !== undefined || strong2 !== undefined) node = <strong key={key}>{inline((strong ?? strong2)!, how, depth + 1)}</strong>;
    else if (struck !== undefined) node = <s key={key}>{inline(struck, how, depth + 1)}</s>;
    else node = <em key={key}>{inline((em ?? em2)!, how, depth + 1)}</em>;
    if (at > last) parts.push(text.slice(last, at));
    parts.push(node);
    last = at + taken;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** Single line breaks stay visible, as on GitHub. */
const lines = (rows: readonly string[], how: Reading) => rows.map((row, index) => <Fragment key={index}>{index > 0 && <br />}{inline(row, how)}</Fragment>);

const FENCE = /^\s{0,3}(`{3,}|~{3,})/u;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*$/u;
const RULE = /^\s{0,3}(?:[-*_]\s*){3,}$/u;
const ITEM = /^(\s*)(?:[-*+]|(\d{1,9})[.)])\s+(.*)$/u;
const TABLE = /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?\s*)?$/u;
const cells = (row: string) => row.trim().replace(/^\||\|$/gu, "").split(/(?<!\\)\|/u).map((cell) => cell.trim().replaceAll("\\|", "|"));

function clean(source: string): string {
  return source
    .replace(/\r\n?/gu, "\n")
    .replace(/<!--[\s\S]*?(?:-->|$)/gu, "")
    .replace(/<img\b[^>]{0,500}?\bsrc="(https:\/\/[^"\s]{1,1000})"[^>]{0,500}>/giu, "[Immagine]($1)")
    .replace(/<br\s*\/?>/giu, "\n")
    .replace(/<\/?(?:details|summary|p|div|sub|sup|kbd|center|b|i|strong|em|h[1-6]|ul|ol|li|picture|source)\b[^>]{0,300}>/giu, "");
}

function List({ rows, how }: { rows: readonly string[]; how: Reading }) {
  type Item = { text: string[]; nested: string[] };
  const first = ITEM.exec(rows[0]!)!;
  const base = first[1]!.length;
  const items: Item[] = [];
  for (const row of rows) {
    const match = ITEM.exec(row);
    const current = items.at(-1);
    if (match && match[1]!.length <= base + 1) items.push({ text: [match[3]!], nested: [] });
    else if (current && (match || current.nested.length > 0)) current.nested.push(row);
    else current?.text.push(row.trim());
  }
  const content = items.map((item, index) => {
    const box = /^\[([ xX])\]\s+/u.exec(item.text[0]!);
    const text = box ? [item.text[0]!.slice(box[0].length), ...item.text.slice(1)] : item.text;
    return (
      <li key={index}>
        {box && (box[1] === " " ? "Da fare: " : "Fatto: ")}{lines(text, how)}
        {item.nested.length > 0 && blocks(item.nested, how)}
      </li>
    );
  });
  return first[2] ? <ol start={Number(first[2])}>{content}</ol> : <ul>{content}</ul>;
}

function blocks(rows: readonly string[], how: Reading, depth = 0): ReactNode[] {
  const result: ReactNode[] = [];
  let i = 0;
  while (i < rows.length) {
    const row = rows[i]!;
    const key = i;
    if (!row.trim()) { i += 1; continue; }
    const fence = FENCE.exec(row);
    if (fence) {
      const body: string[] = [];
      for (i += 1; i < rows.length && !rows[i]!.trim().startsWith(fence[1]!); i += 1) body.push(rows[i]!);
      i += 1;
      result.push(<pre key={key} role="region" aria-label="Codice" tabIndex={0}><code>{body.join("\n")}</code></pre>);
      continue;
    }
    const heading = row.length < 1_000 ? HEADING.exec(row) : null;
    if (heading) { result.push(<h3 key={key}>{inline(heading[2]!, how)}</h3>); i += 1; continue; }
    if (RULE.test(row)) { result.push(<hr key={key} />); i += 1; continue; }
    if (/^\s{0,3}>/u.test(row) && depth < 5) {
      const body: string[] = [];
      for (; i < rows.length && /^\s{0,3}>/u.test(rows[i]!); i += 1) body.push(rows[i]!.replace(/^\s{0,3}>\s?/u, ""));
      result.push(<blockquote key={key}>{blocks(body, how, depth + 1)}</blockquote>);
      continue;
    }
    if (ITEM.test(row)) {
      const body: string[] = [];
      for (; i < rows.length && (rows[i]!.trim() ? ITEM.test(rows[i]!) || /^\s{2,}/u.test(rows[i]!) || body.length > 0 && !HEADING.test(rows[i]!) && !FENCE.test(rows[i]!) && rows[i - 1]!.trim() !== ""
        : ITEM.test(rows[i + 1] ?? "")); i += 1) if (rows[i]!.trim()) body.push(rows[i]!);
      result.push(<List key={key} rows={body} how={how} />);
      continue;
    }
    if (row.includes("|") && (rows[i + 1]?.length ?? 0) < 1_000 && TABLE.test(rows[i + 1] ?? "")) {
      const head = cells(row);
      const body: string[][] = [];
      for (i += 2; i < rows.length && rows[i]!.includes("|"); i += 1) body.push(cells(rows[i]!));
      result.push(
        <div key={key} role="region" aria-label="Tabella" tabIndex={0} data-table="">
          <table>
            <thead><tr>{head.map((cell, n) => <th key={n} scope="col">{inline(cell, how)}</th>)}</tr></thead>
            <tbody>{body.map((line, n) => <tr key={n}>{head.map((_, m) => <td key={m}>{inline(line[m] ?? "", how)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
      continue;
    }
    const body: string[] = [];
    for (; i < rows.length && rows[i]!.trim() && !(body.length > 0 && (FENCE.test(rows[i]!) || HEADING.test(rows[i]!) || ITEM.test(rows[i]!) || /^\s{0,3}>/u.test(rows[i]!) || RULE.test(rows[i]!))); i += 1) body.push(rows[i]!.trim());
    result.push(<p key={key}>{lines(body, how)}</p>);
  }
  return result;
}

/** `words` from `wordsWith`, on the pages where people can be named. `github`: the text was written there. */
export function Markdown({ source, words = NOBODY, github = false }: { source: string; words?: RegExp; github?: boolean }) {
  return <>{blocks(clean(source).split("\n"), { words, github })}</>;
}
