import { fill, hasWords, normalize, Translator } from "@/lib/i18n/text";

/**
 * Applies the English dictionary to the rendered page. The pages stay one: same URL, same
 * HTML, same server work. React keeps owning the nodes: only the value of text nodes and of a
 * few attributes changes, never the tree, so its updates land on the node and are translated again.
 */

const INLINE = new Set(["A", "ABBR", "B", "BDI", "BR", "CITE", "CODE", "DATA", "DFN", "EM", "I", "KBD", "MARK", "Q", "S", "SMALL",
  "SPAN", "STRONG", "SUB", "SUP", "TIME", "U", "VAR", "WBR", "tspan", "BUTTON", "SVG", "svg", "IMG"]);
const SKIPPED = "script,style,noscript,textarea,pre,[translate=no],[data-italian]";
const SKIPPED_ATTRIBUTES = "script,style,noscript,pre,[translate=no],[data-italian]";
export const TRANSLATED_ATTRIBUTES = ["aria-label", "title", "placeholder", "alt", "aria-description", "aria-valuetext", "aria-roledescription", "label", "data-label"] as const;

export type Unit = { root: Element; segments: { slot: number; nodes: Text[] }[]; key: string; values: string[] };

function isInline(element: Element): boolean {
  return INLINE.has(element.tagName);
}

/** A sentence is an element with text of its own, together with the inline elements inside it. */
function ownsSentence(element: Element, read: (node: Text) => string): boolean {
  let text = false;
  for (const child of element.childNodes) {
    if (child.nodeType === 3) text ||= /\p{L}|\d/u.test(read(child as Text));
  }
  if (!text) return false;
  for (const child of element.querySelectorAll("*")) if (!isInline(child) && !child.closest("svg")) return false;
  return true;
}

function hasSource(element: Element, read: (node: Text) => string): boolean {
  for (const child of element.childNodes) {
    if (child.nodeType === 3 ? read(child as Text).trim() : child.nodeType === 1 && hasSource(child as Element, read)) return true;
  }
  return false;
}

export function buildUnit(root: Element, read: (node: Text) => string): Unit {
  const segments: Unit["segments"] = [];
  let slot = 0;
  const values: string[] = [];
  let key = "";
  let tag = 0;
  const walk = (element: Element) => {
    let run: Text[] = [];
    const flush = () => {
      if (!run.length) return;
      const part = normalize(run.map(read).join(""), values.length);
      values.push(...part.values);
      key += part.key;
      segments.push({ slot, nodes: run });
      run = [];
    };
    for (const child of element.childNodes) {
      if (child.nodeType === 3) run.push(child as Text);
      else if (child.nodeType === 1) {
        flush();
        const index = ++tag;
        // Emptiness is read from the source: a translation can leave a node with no text.
        if ((child as Element).matches(SKIPPED) || !hasSource(child as Element, read)) { key += `<${index}/>`; slot += 1; }
        else { key += `<${index}>`; slot += 1; walk(child as Element); key += `</${index}>`; slot += 1; }
      }
    }
    flush();
  };
  walk(root);
  return { root, segments, key: key.trim(), values };
}

/** Visits the sentences below an element; text outside a sentence is a sentence of one node. */
export function eachUnit(element: Element, read: (node: Text) => string, visit: (unit: Unit) => void): void {
  if (element.closest(SKIPPED)) return;
  const walk = (current: Element) => {
    if (current.matches(SKIPPED)) return;
    if (ownsSentence(current, read)) { visit(buildUnit(current, read)); return; }
    let run: Text[] = [];
    const flush = () => {
      if (!run.some((node) => read(node).trim())) { run = []; return; }
      const { key, values } = normalize(run.map(read).join(""));
      visit({ root: current, segments: [{ slot: 0, nodes: run }], key: key.trim(), values: [...values] });
      run = [];
    };
    for (const child of current.childNodes) {
      if (child.nodeType === 3) run.push(child as Text);
      else if (child.nodeType === 1) { flush(); walk(child as Element); }
    }
    flush();
  };
  walk(element);
}

/** The element whose sentence contains this node: a change inside <strong> concerns the whole line. */
export function sentenceRoot(node: Node, read: (node: Text) => string): Element | null {
  let element = node.nodeType === 1 ? node as Element : node.parentElement;
  if (!element) return null;
  let root = element;
  while (element && isInline(element) && element.parentElement) {
    element = element.parentElement;
    if (ownsSentence(element, read)) root = element;
  }
  return root;
}

const TAGS = /<\/?\d+\/?>/;

/** Splits «Lo Stato <1>spende</1> di più» in the texts between the tags, in document order. */
export function splitSegments(template: string): string[] {
  return template.split(TAGS);
}

type NodeState = { source: string; output: string };

export class PageTranslator {
  readonly translator = new Translator();
  /** Called once when a sentence has no entry, to load the dictionary of the rare texts. */
  onMissing: (() => void) | null = null;
  private readonly texts = new Map<Text, NodeState>();
  private readonly attributes = new Map<Element, Map<string, NodeState>>();
  private observer: MutationObserver | null = null;
  private queue = new Set<Element>();
  private scheduled = false;
  private waiting = new Map<Element, number>();
  private timer = 0;

  private readonly read = (node: Text): string => {
    const state = this.texts.get(node);
    const value = node.nodeValue ?? "";
    return state && state.output === value ? state.source : value;
  };

  start(): void {
    if (this.observer) return;
    this.observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "childList") {
          for (const node of record.addedNodes) {
            if (node.nodeType === 1) this.queue.add(node as Element);
          }
          const root = sentenceRoot(record.target, this.read);
          if (root && root !== document.body && isTextual(record)) this.queue.add(root);
        } else if (record.type === "characterData") {
          const state = this.texts.get(record.target as Text);
          if (state && state.output === record.target.nodeValue) continue;
          const root = sentenceRoot(record.target, this.read);
          if (root) this.queue.add(root);
        } else {
          const element = record.target as Element;
          const state = this.attributes.get(element)?.get(record.attributeName!);
          if (!state || state.output !== element.getAttribute(record.attributeName!)) this.translateAttributes(element);
        }
      }
      this.schedule();
    });
    this.observer.observe(document.documentElement, {
      subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...TRANSLATED_ATTRIBUTES],
    });
    this.refresh();
  }

  refresh(): void {
    this.queue.add(document.documentElement);
    this.flush();
  }

  stop(): void {
    this.observer?.disconnect();
    this.observer = null;
    window.clearTimeout(this.timer);
    this.timer = 0;
    this.queue.clear();
    this.waiting.clear();
    for (const [node, state] of this.texts) if (node.nodeValue === state.output) node.nodeValue = state.source;
    for (const [element, states] of this.attributes) {
      for (const [name, state] of states) if (element.getAttribute(name) === state.output) element.setAttribute(name, state.source);
    }
    this.texts.clear();
    this.attributes.clear();
  }

  private schedule(): void {
    if (this.scheduled || !this.queue.size) return;
    this.scheduled = true;
    // Same task as React's commit, before the browser paints.
    queueMicrotask(() => { this.scheduled = false; if (this.observer) this.flush(); });
  }

  private flush(): void {
    const roots = [...this.queue];
    this.queue.clear();
    for (const root of roots) {
      if (!root.isConnected || roots.some((other) => other !== root && other.contains(root))) continue;
      eachUnit(root, this.read, (unit) => this.apply(unit));
      if (root.closest(SKIPPED)) continue;
      this.translateAttributes(root);
      for (const element of root.querySelectorAll(TRANSLATED_ATTRIBUTES.map((name) => `[${name}]`).join())) this.translateAttributes(element);
    }
    if (this.texts.size > 4_000) for (const node of this.texts.keys()) if (!node.isConnected) this.texts.delete(node);
    if (this.attributes.size > 2_000) for (const node of this.attributes.keys()) if (!node.isConnected) this.attributes.delete(node);
  }

  private apply(unit: Unit): void {
    if (!this.ready(unit.root)) return;
    const whole = hasWords(unit.key) ? this.translator.lookup(unit.key) : unit.key;
    const parts = whole === null ? null : splitSegments(whole).map((part) => fill(part, unit.values));
    const slots = splitSegments(unit.key);
    if (parts && parts.length === slots.length) {
      for (const { slot, nodes } of unit.segments) this.write(nodes, parts[slot]!);
      return;
    }
    // No entry for the sentence: its pieces can still be known labels.
    let missing = false;
    for (const { nodes } of unit.segments) {
      const source = nodes.map(this.read).join("");
      const output = this.translator.translate(source);
      if (output === null) {
        missing ||= hasWords(source);
        // The Italian words changed under a previous translation: show them, not the old English.
        for (const node of nodes) if (this.texts.has(node)) this.restore(node);
      } else this.write(nodes, output);
    }
    if (missing) this.onMissing?.();
  }

  private restore(node: Text): void {
    const source = this.read(node);
    this.texts.delete(node);
    if (node.nodeValue !== source) node.nodeValue = source;
  }

  /** The sentence goes in the first node that has text; the ones React split off stay empty. */
  private write(nodes: readonly Text[], output: string): void {
    const sources = nodes.map(this.read);
    const target = Math.max(0, sources.findIndex((source) => source.trim() !== ""));
    const joined = sources.join("");
    const lead = /^\s/.test(joined) && !/^\s/.test(output) ? " " : "";
    const tail = /\s$/.test(joined) && !/\s$/.test(output) ? " " : "";
    nodes.forEach((node, index) => {
      const value = index === target ? `${lead}${output}${tail}` : "";
      const option = node.parentElement;
      // Without a value attribute an <option> submits its text: keep the Italian one.
      if (option?.tagName === "OPTION" && !option.hasAttribute("value")) option.setAttribute("value", joined.trim());
      this.texts.set(node, { source: sources[index]!, output: value });
      if (node.nodeValue !== value) node.nodeValue = value;
    });
  }

  private translateAttributes(element: Element): void {
    if (element.closest(SKIPPED_ATTRIBUTES) || !this.ready(element)) return;
    for (const name of TRANSLATED_ATTRIBUTES) {
      const value = element.getAttribute(name);
      if (!value) continue;
      const states = this.attributes.get(element) ?? new Map<string, NodeState>();
      const state = states.get(name);
      const source = state && state.output === value ? state.source : value;
      const output = this.translator.translate(source);
      if (output === null) {
        if (hasWords(source)) this.onMissing?.();
        states.delete(name);
        if (value !== source) element.setAttribute(name, source);
        continue;
      }
      states.set(name, { source, output });
      this.attributes.set(element, states);
      if (output !== value) element.setAttribute(name, output);
    }
  }

  /**
   * Text changed before React hydrates it is a mismatch. An element is ready once React has
   * claimed it; the ones React never claims (map labels, third-party widgets) after three seconds.
   */
  private ready(element: Element): boolean {
    if (element.closest("head")) return true;
    if (Object.keys(element).some((key) => key.startsWith("__react"))) { this.waiting.delete(element); return true; }
    const since = this.waiting.get(element);
    if (since !== undefined && performance.now() - since > 3_000) return true;
    if (since === undefined) this.waiting.set(element, performance.now());
    if (!this.timer) {
      this.timer = window.setTimeout(() => {
        this.timer = 0;
        for (const waiting of this.waiting.keys()) {
          if (waiting.isConnected) this.queue.add(sentenceRoot(waiting, this.read) ?? waiting);
          else this.waiting.delete(waiting);
        }
        this.flush();
      }, 120);
    }
    return false;
  }
}

function isTextual(record: MutationRecord): boolean {
  for (const node of record.addedNodes) if (node.nodeType === 3 || isInline(node as Element)) return true;
  for (const node of record.removedNodes) if (node.nodeType === 3) return true;
  return false;
}
