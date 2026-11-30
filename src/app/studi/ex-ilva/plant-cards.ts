import type { Map as MapLibreMap, MapGeoJSONFeature, MapMouseEvent, Popup } from "maplibre-gl";

import { describePlant, type PlantProps } from "@/lib/ex-ilva-plant-info";

import styles from "./plant-map.module.css";

const LAYERS = ["plants", "factory", "concessions"];
/** Stacks are a few pixels wide: they are searched around the pointer. */
const REACH = 7;

/** Explains the structure under the pointer. `mains` has the part that describes each group. */
export function createCards(map: MapLibreMap, popup: Popup, mains: Map<string, PlantProps>, year: () => number) {
  let lit: { source: string; id: string | number } | null = null;

  const clear = () => {
    if (lit) map.setFeatureState(lit, { hover: false });
    lit = null;
    popup.remove();
    map.getCanvas().style.cursor = "";
  };
  const isStack = (f: MapGeoJSONFeature) => ["stack", "e312"].includes(f.properties.kind);
  const inspect = ({ point: { x, y }, lngLat }: MapMouseEvent) => {
    const layers = LAYERS.filter((id) => map.getLayoutProperty(id, "visibility") !== "none");
    const found = map.queryRenderedFeatures([[x - REACH, y - REACH], [x + REACH, y + REACH]], { layers }).find(isStack)
      ?? map.queryRenderedFeatures([x, y], { layers })[0];
    if (!found || found.id === undefined) return clear();
    if (lit?.source !== found.source || lit.id !== found.id) {
      clear();
      lit = { source: found.source, id: found.id };
      map.setFeatureState(lit, { hover: true });
      map.getCanvas().style.cursor = "help";
      const own = { ...found.properties, ...(found.layer.id === "concessions" ? { kind: "concession" } : {}) } as PlantProps;
      const { title, detail, credit } = describePlant(mains.get(found.properties.group) ?? own, year());
      const card = document.createElement("div");
      card.className = styles.card;
      card.dataset.plantCard = "";
      for (const [tag, text] of [["strong", title], ["span", detail], ["small", credit]]) {
        card.appendChild(document.createElement(tag)).textContent = text.charAt(0).toUpperCase() + text.slice(1);
      }
      popup.setDOMContent(card).addTo(map);
    }
    popup.setLngLat(lngLat);
  };
  map.on("mousemove", inspect);
  // Touch screens have no hover.
  map.on("click", inspect);
  map.getCanvas().addEventListener("mouseleave", clear);
  map.getCanvas().addEventListener("keydown", (event) => {
    if (event.key === "Escape") clear();
  });
  return { clear };
}
