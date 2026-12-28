/** Parser CSV minimale per le tabelle pubblicate dalla dashboard TrainStats. */
export function parseTrainstatsCsv(text: string): Record<string, string | null>[] {
  const lines: string[][] = [[""]];
  let quoted = false;
  for (let at = text.charCodeAt(0) === 0xfeff ? 1 : 0; at < text.length; at += 1) {
    const char = text[at]!;
    const line = lines.at(-1)!;
    if (quoted && char === "\"" && text[at + 1] === "\"") {
      line[line.length - 1] += char;
      at += 1;
    } else if (char === "\"") {
      quoted = !quoted;
    } else if (!quoted && char === ",") {
      line.push("");
    } else if (!quoted && char === "\n") {
      lines.push([""]);
    } else if (quoted || char !== "\r") {
      line[line.length - 1] += char;
    }
  }
  const [names = [], ...rows] = lines.filter((row) => row.length > 1 || row[0] !== "");
  return rows.map((row) =>
    Object.fromEntries(
      names.map((name, index) => {
        const value = row[index];
        return [name, value === undefined || value === "" ? null : value];
      }),
    ),
  );
}

export function num(value: string | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function monthInYear(mese: string | null, year: string): boolean {
  return String(mese ?? "").startsWith(`${year}-`);
}

export function monthInRange(mese: string | null, from: number, to: number): boolean {
  const match = /^(\d{4})-(\d{2})$/u.exec(String(mese ?? ""));
  if (!match) return false;
  const month = Number(match[2]);
  return month >= from && month <= to;
}