"use client";

import { useEffect } from "react";

const OPEN_MENUS = "details[data-immersive-menu][open]";

/**
 * The bar's menus (maps, «Fonti e limiti», «Tempo reale») behave as menus:
 * one open at a time, closed by a tap elsewhere or by Escape (focus returns to
 * the label). Plain <details> still opens and closes before hydration.
 */
export function ImmersiveMenus() {
  useEffect(() => {
    const openMenus = () => [...document.querySelectorAll<HTMLDetailsElement>(OPEN_MENUS)];
    const onPointerDown = (event: PointerEvent) => {
      for (const menu of openMenus()) if (!menu.contains(event.target as Node)) menu.open = false;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      for (const menu of openMenus()) {
        menu.open = false;
        menu.querySelector("summary")?.focus();
      }
    };
    const onToggle = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLDetailsElement) || !target.open || !target.matches("[data-immersive-menu]")) return;
      for (const menu of openMenus()) if (menu !== target) menu.open = false;
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("toggle", onToggle, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("toggle", onToggle, true);
    };
  }, []);
  return null;
}
