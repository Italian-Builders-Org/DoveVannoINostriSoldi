"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import { publicSurfacePath } from "@/lib/snapshot-routing";
import { getLanguage, subscribeToLanguage } from "@/lib/i18n/language";
import { DICTIONARY_VERSION } from "@/lib/i18n/manifest";
import { englishPage, hasEnglish } from "@/lib/i18n/pages";
import type { PageTranslator } from "@/lib/i18n/dom";

const loaded = new Map<string, Promise<void>>();

function load(page: PageTranslator, group: string): Promise<void> {
  let request = loaded.get(group);
  if (!request) {
    request = fetch(`/i18n/en/${group}.json?v=${DICTIONARY_VERSION}`)
      .then((response) => { if (!response.ok) throw new Error(`Dictionary ${group}: ${response.status}`); return response.json(); })
      .then((dictionary) => { page.translator.add(dictionary); });
    loaded.set(group, request);
    // A failed download is retried at the next page or switch, not remembered.
    request.catch(() => loaded.delete(group));
  }
  return request;
}

function groupOf(pathname: string): string {
  return pathname.split("/").filter(Boolean).join("--") || "home";
}

/**
 * Applies the English version. On the pages without one only the site's own frame is translated.
 * Nothing is downloaded, and nothing runs, until a reader chooses English.
 */
export function PageLanguage() {
  const pathname = publicSurfacePath(usePathname());
  const page = useRef<PageTranslator | null>(null);

  // Before the observer sees the new page: without an English version its content is left alone.
  useLayoutEffect(() => {
    const content = document.getElementById("contenuto-principale");
    if (!content) return;
    const mark = () => {
      const italian = getLanguage() === "en" && !hasEnglish(pathname);
      content.toggleAttribute("data-italian", italian);
      if (italian) content.lang = "it"; else content.removeAttribute("lang");
    };
    mark();
    return subscribeToLanguage(mark);
  }, [pathname]);

  useEffect(() => {
    let current = true;
    const root = document.documentElement;
    const sync = async () => {
      if (getLanguage() === "it") {
        root.lang = "it";
        delete root.dataset.translating;
        page.current?.stop();
        return;
      }
      try {
        // Two calls can wait for this import together: both must use the translator that gets the dictionary.
        const { PageTranslator } = await import("@/lib/i18n/dom");
        page.current ??= new PageTranslator();
        const translator = page.current;
        const english = englishPage(pathname);
        const group = english ? groupOf(english) : null;
        await Promise.all([load(translator, "common"), group ? load(translator, group) : null]);
        if (!current || getLanguage() !== "en") return;
        root.lang = "en";
        translator.onMissing = group ? () => {
          translator.onMissing = null;
          load(translator, "rest").then(() => { if (getLanguage() === "en") translator.refresh(); }, () => {});
        } : null;
        translator.start();
        translator.refresh();
      } catch {
        // Without its dictionary the page stays readable in Italian.
      } finally {
        if (current) delete root.dataset.translating;
      }
    };
    void sync();
    const unsubscribe = subscribeToLanguage(() => { void sync(); });
    return () => { current = false; unsubscribe(); };
  }, [pathname]);

  // The forms that open a new address («Rome» on the PNRR projects) ask the server, which knows the Italian names.
  useEffect(() => {
    let rules: typeof import("@/lib/i18n/search") | null = null;
    const prepare = () => {
      if (getLanguage() === "en") void import("@/lib/i18n/search").then((loaded) => { rules = loaded; }, () => {});
    };
    const onSubmit = (event: SubmitEvent) => {
      const form = event.target;
      if (!rules || getLanguage() !== "en" || !(form instanceof HTMLFormElement) || !form.hasAttribute("action")) return;
      for (const field of form.querySelectorAll<HTMLInputElement>("input[type=search][name]")) {
        field.value = form.getAttribute("action") === "/cerca" ? rules.italianQuery(field.value)
          : field.name === "comune" ? rules.italianPlaces(field.value) : rules.italianStems(field.value);
      }
    };
    prepare();
    const unsubscribe = subscribeToLanguage(prepare);
    document.addEventListener("submit", onSubmit, true);
    return () => { unsubscribe(); document.removeEventListener("submit", onSubmit, true); };
  }, []);

  return null;
}
