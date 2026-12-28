import { MOBILITA_MAP_PATH } from "@/lib/site";

export type ImmersiveMapId = "mobilita" | "politica" | "comuni" | "ex-ilva" | "ritardi-treni";

/**
 * The full-screen maps, named once: the home tiles and every map's own bar
 * (title and list of maps) read these, so the names cannot drift apart.
 * `short` names the map on phones, where the full name would wrap.
 * The pictures for the home stand on a white ground and hold no text.
 */
export const IMMERSIVE_MAPS: ReadonlyArray<{
  id: ImmersiveMapId;
  href: string;
  title: string;
  short: string;
  text: string;
  image: string;
  width: number;
  height: number;
}> = [
  {
    id: "mobilita",
    image: "/home/mappa-mobilita.webp",
    width: 900,
    height: 528,
    href: MOBILITA_MAP_PATH,
    title: "Mappa della mobilità",
    short: "Mobilità",
    text: "Dove tram, metro e bus rallentano, dagli orari ufficiali.",
  },
  {
    id: "politica",
    image: "/home/mappa-politica.webp",
    width: 900,
    height: 528,
    href: "/politici",
    title: "Mappa della politica",
    short: "Politica",
    text: "Camera, Senato e Governo: gruppi, incarichi, presenze e voti.",
  },
  {
    id: "comuni",
    image: "/home/mappa-dei-comuni.webp",
    width: 900,
    height: 726,
    href: "/comuni/mappa",
    title: "Mappa dei Comuni",
    short: "Comuni",
    text: "Spese, servizi, appalti e redditi di 7.894 Comuni, in 2D e 3D.",
  },
  {
    id: "ex-ilva",
    image: "/home/mappa-ex-ilva.webp",
    width: 900,
    height: 528,
    href: "/mappe/ex-ilva",
    title: "L'ex Ilva nel tempo",
    short: "Ex Ilva",
    text: "Lo stabilimento di Taranto dal 1955: impianti, eventi e soldi pubblici anno per anno.",
  },
  {
    id: "ritardi-treni",
    image: "/home/mappa-ritardi-treni.webp",
    width: 900,
    height: 528,
    href: "/mappe/ritardi-treni",
    title: "Mappa dei ritardi",
    short: "Ritardi treni",
    text: "Quanti treni arrivano in ritardo e quante fermate saltano, stazione per stazione dal 2020.",
  },
];
