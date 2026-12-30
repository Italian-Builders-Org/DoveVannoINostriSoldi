"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { getLanguage, subscribeToLanguage } from "@/lib/i18n/language";
import { hasEnglish } from "@/lib/i18n/pages";
import { isImmersiveSurface } from "@/lib/politici-immersive";
import { PUBLIC_SITE_URL, SUPPORT_EMAIL } from "@/lib/site";
import { publicSurfacePath } from "@/lib/snapshot-routing";
import styles from "./language-notice.module.css";

function requestHref(pathname: string): string {
  const subject = "English version request";
  const page = hasEnglish(pathname) ? "" : `${PUBLIC_SITE_URL}${pathname}`;
  const body = `Hello,\n\nI would like to read this page in English: ${page}\n`;
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Shown each time a reader picks English: which pages are translated and how to ask for others. */
export function LanguageDialog({ onClose }: Readonly<{ onClose: () => void }>) {
  const pathname = publicSurfacePath(usePathname());
  const ref = useRef<HTMLDialogElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
    confirm.current?.focus();
  }, []);
  return (
    <dialog ref={ref} className={styles.dialog} lang="en" translate="no" aria-labelledby="language-dialog-title"
      onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className={styles.panel}>
        <h2 id="language-dialog-title">Not every page is in English yet</h2>
        <p>
          We translated the main pages and all our studies, starting from what is most useful to readers outside Italy.
          The other pages and the AI assistant are in Italian.
        </p>
        <p>Would you like to read another page in English? Write to us and tell us which one.</p>
        <p><a className={styles.address} href={requestHref(pathname)}>{SUPPORT_EMAIL}</a></p>
        <div className={styles.actions}>
          <button ref={confirm} type="button" className="btn btn-primary" onClick={() => ref.current?.close()}>Continue in English</button>
          <a className="btn btn-secondary" href={requestHref(pathname)}>Email us</a>
        </div>
      </div>
    </dialog>
  );
}

/** Above the content of a page that has no English version. */
export function ItalianOnlyNotice() {
  const path = usePathname();
  const pathname = publicSurfacePath(path);
  const language = useSyncExternalStore(subscribeToLanguage, getLanguage, () => "it" as const);
  if (language !== "en" || hasEnglish(pathname) || isImmersiveSurface(path, window.location.hostname)) return null;
  return (
    <p className={`shell ${styles.notice}`} lang="en" translate="no" role="note">
      <span>This page is only available in Italian. </span>
      <a href={requestHref(pathname)}>Ask us to translate it</a>
    </p>
  );
}
