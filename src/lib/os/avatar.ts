/** Pixel avatars: six choices, drawn on a 12 by 12 grid. The numbers are what the database keeps. */

type Part = Readonly<{ label: string; names: readonly string[]; colors?: readonly string[] }>;

export const AVATAR_PARTS: readonly Part[] = [
  { label: "Capelli", names: ["Senza", "Corti", "Lunghi", "Ricci", "Raccolti", "Cappello", "Velo"] },
  {
    label: "Colore di capelli, cappello o velo",
    names: ["Nero", "Castano", "Rosso", "Biondo", "Grigio", "Viola"],
    colors: ["#1b1b1f", "#6a4328", "#b4501f", "#dcae4a", "#a4acac", "#6b4fa0"],
  },
  {
    label: "Pelle",
    names: ["Molto chiara", "Chiara", "Media", "Scura", "Molto scura", "Verde acqua"],
    colors: ["#f8dcc8", "#eebd98", "#c98b5f", "#8f5a37", "#5a3622", "#7fdccb"],
  },
  { label: "Viso", names: ["Niente", "Occhiali", "Barba", "Occhiali e barba"] },
  {
    label: "Maglia",
    names: ["Blu scuro", "Rosso", "Verde", "Azzurro", "Giallo"],
    colors: ["#22303c", "#b5483a", "#2e6f4e", "#4a86c8", "#e0a526"],
  },
  {
    label: "Sfondo",
    names: ["Acqua", "Giallo", "Celeste", "Rosa", "Lilla", "Grigio"],
    colors: ["#00c4a7", "#ffd166", "#8ecbff", "#ffb3a7", "#d3c3f5", "#cfd8d8"],
  },
];

export const DEFAULT_AVATAR: readonly number[] = [1, 0, 1, 0, 0, 0];

export function isAvatar(value: unknown): value is readonly number[] {
  return Array.isArray(value) && value.length === AVATAR_PARTS.length &&
    value.every((choice, part) => Number.isInteger(choice) && choice >= 0 && choice < AVATAR_PARTS[part]!.names.length);
}

/** Each four numbers are x, y, width and height. */
const HAIR = [
  "",
  "3 1 6 1 3 2 6 1 3 3 1 1 8 3 1 1",
  "3 1 6 1 2 2 8 1 2 3 2 1 8 3 2 1 2 4 1 5 9 4 1 5",
  "3 0 2 1 6 0 2 1 2 1 8 1 1 2 10 1 2 3 2 1 8 3 2 1 1 4 2 1 9 4 2 1",
  "5 0 2 1 3 1 6 1 3 2 6 1 3 3 1 1 8 3 1 1",
  "3 1 6 1 3 2 6 1 2 3 9 1",
  "3 1 6 1 2 2 8 1 2 3 1 6 9 3 1 6 3 3 1 1 8 3 1 1 3 9 6 1",
] as const;

function path(rects: string): string {
  const values = rects.split(" ");
  let result = "";
  for (let i = 0; i + 3 < values.length; i += 4) {
    result += `M${values[i]} ${values[i + 1]}h${values[i + 2]}v${values[i + 3]}h-${values[i + 2]}z`;
  }
  return result;
}

export function avatarLayers(value: readonly number[]): { d: string; fill: string }[] {
  const [hair, hairColor, skinColor, face, shirt, background] = isAvatar(value) ? value : DEFAULT_AVATAR;
  const color = (part: number, choice: number) => AVATAR_PARTS[part]!.colors![choice]!;
  const hairFill = color(1, hairColor!);
  const skin = color(2, skinColor!);
  const dark = "#14181a";
  const glasses = face! % 2 === 1;
  const beard = face! > 1;
  return [
    { d: "0 0 12 12", fill: color(5, background!) },
    { d: "5 9 2 1 3 3 6 6", fill: skin },
    { d: "3 10 6 1 2 11 8 1", fill: color(4, shirt!) },
    ...(beard ? [{ d: "3 7 6 2 4 9 4 1", fill: hairFill }] : []),
    { d: "5 7 2 1", fill: beard ? skin : "#a33b34" },
    ...(glasses
      ? [{ d: "3 4 6 2 2 4 8 1", fill: dark }, { d: "4 5 1 1 7 5 1 1", fill: "#dff3f0" }]
      : [{ d: "4 5 1 1 7 5 1 1", fill: dark }]),
    ...(HAIR[hair!] ? [{ d: HAIR[hair!]!, fill: hairFill }] : []),
  ].map((layer) => ({ d: path(layer.d), fill: layer.fill }));
}
