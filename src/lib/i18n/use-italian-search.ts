"use client";

import { useCallback, useEffect, useState } from "react";
import { getLanguage, subscribeToLanguage } from "@/lib/i18n/language";

type Rules = typeof import("@/lib/i18n/search");

/**
 * The lists of the pages hold Italian names: a reader of the English version who types «Rome» or
 * «rent» must find Roma and the «affitti». In Italian the text goes through unchanged and nothing is downloaded.
 */
export function useItalianSearch(kind: "places" | "words"): (text: string) => string {
  const [rules, setRules] = useState<Rules | null>(null);
  useEffect(() => {
    let current = true;
    const sync = () => {
      if (getLanguage() === "it") setRules(null);
      else import("@/lib/i18n/search").then((loaded) => { if (current && getLanguage() === "en") setRules(loaded); }, () => {});
    };
    sync();
    const stop = subscribeToLanguage(sync);
    return () => { current = false; stop(); };
  }, []);
  return useCallback((text: string) => rules === null ? text : kind === "places" ? rules.italianPlaces(text) : rules.italianStems(text), [rules, kind]);
}
