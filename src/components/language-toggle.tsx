"use client";

import dynamic from "next/dynamic";
import { useRef, useState, useSyncExternalStore } from "react";
import { getLanguage, setLanguage, subscribeToLanguage, type Language } from "@/lib/i18n/language";

// Downloaded only when a reader picks English.
const LanguageDialog = dynamic(() => import("./language-notice").then((module) => module.LanguageDialog), { ssr: false });

const LANGUAGES: readonly { code: Language; name: string }[] = [
  { code: "it", name: "Italiano" },
  { code: "en", name: "English" },
];

/** Each language is written in its own language, so its name is never translated. */
export function LanguageToggle() {
  const language = useSyncExternalStore(subscribeToLanguage, getLanguage, () => "it" as const);
  const [notice, setNotice] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  // On narrow phones the chosen language is hidden: the focus goes to the one still on screen.
  const restoreFocus = (chosen: Language) => {
    const buttons = [...root.current?.querySelectorAll<HTMLButtonElement>(":scope > button") ?? []];
    (buttons.find((button) => button.lang === chosen && button.checkVisibility()) ?? buttons.find((button) => button.checkVisibility()))
      ?.focus({ preventScroll: true });
  };
  return (
    <div ref={root} data-language-toggle className="language-toggle" role="group" aria-label="Lingua · Language" translate="no">
      {LANGUAGES.map(({ code, name }) => (
        <button key={code} type="button" lang={code} aria-pressed={language === code} aria-label={name}
          onClick={() => {
            if (code === language) return;
            setLanguage(code);
            setNotice(code === "en");
            if (code === "it") requestAnimationFrame(() => restoreFocus("it"));
          }}>
          <span className="language-toggle-long" aria-hidden="true">{name}</span>
          <span className="language-toggle-short" aria-hidden="true">{code.toUpperCase()}</span>
        </button>
      ))}
      {notice ? <LanguageDialog onClose={() => { setNotice(false); restoreFocus("en"); }} /> : null}
    </div>
  );
}
