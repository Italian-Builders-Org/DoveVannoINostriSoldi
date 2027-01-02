"use client";

import { publicSurfacePath } from "@/lib/snapshot-routing";

import { IntentLink } from "@/components/intent-link";
import { BrandMark } from "@/components/brand-mark";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { LanguageToggle } from "@/components/language-toggle";
import { ThemeToggle } from "@/components/theme-toggle";
import { HeaderSearch } from "@/components/header-search";
import { ReportProblemButton } from "@/components/report-problem/report-problem-button";
import { Icon, type IconName } from "@/components/icons";
import { BrandIcon } from "@/components/brand-icons";
import { SECTION_HUES } from "@/lib/section-hues";
import {
  DVNS_INDEX_METHOD,
  PRIMARY_NAV,
  PROJECT_SUPPORT_LINKS,
  isNavBranchActive,
  isNavChildActive,
  isNavSectionActive,
  type NavIcon,
  type NavLink,
} from "@/lib/site-navigation";
import { NEWSLETTER_URL, REPO_URL } from "@/lib/site";
import styles from "./navigation.module.css";

const MOBILE_SECTION_LABELS: Readonly<Record<string, string>> = {
  "/economia": "Economia",
  "/coesione": "Fondi",
  "/controlli": "Controlli",
};

const QUICK_SECTIONS = PRIMARY_NAV.filter(({ href }) =>
  ["/", "/spese", "/economia", "/territori", "/coesione", "/istituzioni", "/controlli", "/fonti", "/studi"].includes(href)
);

// Section keys and icon names coincide today; the map keeps them decoupled.
const NAV_ICONS: Record<NavIcon, IconName> = {
  home: "home",
  news: "news",
  business: "business",
  education: "education",
  society: "society",
  money: "money",
  economy: "economy",
  map: "map",
  projects: "projects",
  institutions: "institutions",
  entities: "entities",
  checks: "checks",
  assistant: "assistant",
  sources: "sources",
  research: "research",
  simulators: "simulators",
};


type NavigationLocation = Readonly<{ pathname: string; currentSearch: string | null }>;

function NavSubtree({
  links,
  pathname,
  currentSearch,
  idPrefix,
  onNavigate,
  depth = 1,
}: NavigationLocation & Readonly<{
  links: readonly NavLink[];
  idPrefix: string;
  onNavigate?: () => void;
  depth?: number;
}>) {
  // Match top-level disclosure: an explicit null on this pathname means "closed",
  // even when the branch is route-active (otherwise Appalti cannot be collapsed
  // while viewing /appalti/*).
  const [selection, setSelection] = useState<{ pathname: string; href: string | null } | null>(null);
  const activeBranch = links.find((link) => link.children?.length && isNavBranchActive(pathname, link, currentSearch ?? ""));
  const openNestedHref = selection?.pathname === pathname
    ? selection.href
    : (activeBranch?.href ?? null);

  return (
    <>
      {links.map((child, index) => {
        // A themed run of links (the studies menu) opens with its heading, once.
        const groupHeading = child.group && child.group !== links[index - 1]?.group
          ? <li key={`group:${child.group}`} className="nav-subgroup">{child.group}</li>
          : null;
        const hasNested = Boolean(child.children?.length);
        const nestedOpen = hasNested && openNestedHref === child.href;
        const nestedId = `${idPrefix}-${child.href.replace(/^\//, "").replace(/[/?=&]/g, "-")}`;
        const current = currentSearch !== null
          && isNavChildActive(pathname, child.href, links, currentSearch)
          && !(
            hasNested
            && child.children!.some((nested) => isNavBranchActive(pathname, nested, currentSearch))
          );
        return [groupHeading, (
          <li
            key={`${child.href}:${child.label}`}
            className={hasNested ? "nav-subitem nav-subitem-has-menu" : "nav-subitem"}
            data-open={nestedOpen ? "true" : undefined}
          >
            <IntentLink
              href={child.href}
              onNavigate={onNavigate}
              aria-current={current ? "page" : undefined}
            >
              {child.label}
            </IntentLink>
            {hasNested ? (
              <button
                type="button"
                className="nav-item-toggle nav-subitem-toggle"
                aria-expanded={nestedOpen}
                aria-controls={nestedId}
                aria-label={`Pagine in ${child.label}`}
                onClick={() => setSelection({ pathname, href: nestedOpen ? null : child.href })}
              >
                <Icon name="chevron-down" size={14} />
              </button>
            ) : null}
            {hasNested ? (
              <ul
                id={nestedId}
                className={depth >= 2 ? "nav-submenu nav-submenu-nested" : "nav-submenu nav-submenu-nested"}
                hidden={!nestedOpen}
                aria-label={`Pagine in ${child.label}`}
              >
                <NavSubtree
                  links={child.children!}
                  pathname={pathname}
                  currentSearch={currentSearch}
                  idPrefix={nestedId}
                  onNavigate={onNavigate}
                  depth={depth + 1}
                />
              </ul>
            ) : null}
          </li>
        )];
      })}
    </>
  );
}

/** The same menu is available on desktop and mobile. */
function NavigationLinks({ pathname, currentSearch, id, forum, onNavigate }:
  NavigationLocation & Readonly<{ id: string; forum: string | null; onNavigate?: () => void }>) {
  const [selection, setSelection] = useState<{ pathname: string; href: string | null } | null>(null);
  const activeSection = PRIMARY_NAV.find((item) => item.children?.length && isNavSectionActive(pathname, item));
  const openHref = selection?.pathname === pathname ? selection.href : activeSection?.href;
  return (
    <nav id={id} className="primary-nav" aria-label="Navigazione principale"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !onNavigate && openHref) {
          event.currentTarget.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')?.focus();
          setSelection({ pathname, href: null });
        }
      }}>
      <div className="nav-sections">
        <ul className="primary-nav-list">
          {PRIMARY_NAV.map((item) => {
            const active = isNavSectionActive(pathname, item);
            const hasChildren = Boolean(item.children?.length);
            const open = openHref === item.href;
            // Key off the section href, not the icon: icons can repeat (or collide).
            const menuKey = item.href.replace(/^\//, "").replace(/\//g, "-") || "home";
            const menuId = `${id}-${menuKey}`;
            return (
              <li key={item.href} className={hasChildren ? "nav-item nav-item-has-menu" : "nav-item"}
                data-section-active={active ? "true" : undefined} data-open={open ? "true" : undefined}>
                {item.href === "/spese" || item.href === "/studi" ? (
                  <span className="sidebar-group">{item.href === "/studi" ? "Pubblicazioni" : "Dati"}</span>
                ) : null}
                <IntentLink href={item.href}
                  aria-current={pathname === item.href && currentSearch === "" && (!hasChildren || !open) ? "page" : undefined}
                  data-section-active={active ? "true" : undefined} onNavigate={onNavigate}>
                  <Icon name={NAV_ICONS[item.icon]} size={19} style={{ color: SECTION_HUES[item.icon] }} />
                  <span className="nav-label">{item.label}</span>
                </IntentLink>
                {item.href === "/dvns-index" ? (
                  <div className="nav-method">
                    <IntentLink href={DVNS_INDEX_METHOD.href} onNavigate={onNavigate}
                      aria-label="Metodo del DVNS Index"
                      aria-current={pathname === DVNS_INDEX_METHOD.href ? "page" : undefined}>
                      {DVNS_INDEX_METHOD.label}
                      <Icon name="chevron-right" size={14} />
                    </IntentLink>
                  </div>
                ) : null}
                {hasChildren ? (
                  <button type="button" className="nav-item-toggle" aria-expanded={open}
                    aria-controls={menuId} aria-label={`Pagine in ${item.label}`}
                    onClick={() => setSelection({ pathname, href: open ? null : item.href })}>
                    <Icon name="chevron-down" size={16} />
                  </button>
                ) : null}
                {hasChildren ? (
                  <ul id={menuId} className="nav-submenu" hidden={!open} aria-label={`Pagine in ${item.label}`}>
                    <NavSubtree
                      links={item.children!}
                      pathname={pathname}
                      currentSearch={currentSearch}
                      idPrefix={menuId}
                      onNavigate={onNavigate}
                    />
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
        <div className="nav-project" role="group" aria-labelledby={`${id}-project`}>
          <span className="sidebar-group" id={`${id}-project`}>Il progetto</span>
          {forum && <a href={forum}><Icon name="chat" />Forum</a>}
          {PROJECT_SUPPORT_LINKS.map(({ href, label }) => (
            <IntentLink key={href} href={href} onNavigate={onNavigate}
              aria-current={pathname === href ? "page" : undefined}>
              <Icon name="help" />
              {label}
            </IntentLink>
          ))}
        </div>
      </div>
    </nav>
  );
}

/**
 * Quick access under the home header. On phones the row scrolls and "Tutte"
 * opens the one full menu: there is no second, shorter list of sections.
 */
function QuickSections({ onOpenAll }: Readonly<{ onOpenAll: (event: { detail: number }) => void }>) {
  return (
    <div className={styles.sections}>
      <nav className={`shell ${styles.bar}`} aria-label="Accesso rapido alle sezioni">
        <div className={styles.links} onFocus={(event) => {
          event.target.scrollIntoView({ block: "nearest", inline: "nearest" });
        }}>
          {QUICK_SECTIONS.map(({ href, icon, label }) => (
            <IntentLink key={href} href={href} aria-current={href === "/" ? "page" : undefined}>
              <Icon name={NAV_ICONS[icon]} size={18} />
              {MOBILE_SECTION_LABELS[href] ? (
                <>
                  <span className={styles.fullLabel}>{label}</span>
                  <span className={styles.shortLabel}>{MOBILE_SECTION_LABELS[href]}</span>
                </>
              ) : label}
            </IntentLink>
          ))}
        </div>
        <button type="button" className={`${styles.all} section-menu-trigger`} aria-haspopup="dialog" aria-controls="mobile-navigation"
          aria-label="Tutte le sezioni: apri il menu completo" onClick={onOpenAll}>
          Tutte
          <Icon name="chevron-right" size={16} />
        </button>
      </nav>
    </div>
  );
}

export function Navigation({ forum }: Readonly<{ forum: string | null }>) {
  const pathname = publicSurfacePath(usePathname());
  const [currentSearch, setCurrentSearch] = useState<string | null>(null);
  return (
    <>
      <Suspense fallback={null}><NavigationSearchSync onChange={setCurrentSearch} /></Suspense>
      <NavigationContent pathname={pathname} currentSearch={currentSearch} forum={forum} />
    </>
  );
}

function NavigationSearchSync({ onChange }: Readonly<{ onChange: (search: string) => void }>) {
  const currentSearch = useSearchParams().toString();
  useLayoutEffect(() => { onChange(currentSearch); }, [currentSearch, onChange]);
  return null;
}

function NavigationContent({ pathname, currentSearch, forum }: NavigationLocation & Readonly<{ forum: string | null }>) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openedLocationRef = useRef("");
  const backdropPointerRef = useRef(false);
  function closeDrawer() {
    const dialog = dialogRef.current;
    // close() restores focus to the trigger synchronously, while the close event
    // fires later: mark the trigger first so the ring never paints after a tap.
    if (dialog?.hasAttribute("data-pointer-open")) mobileTriggerRef.current?.setAttribute("data-pointer-focus", "");
    dialog?.close();
  }
  function openDrawer(event?: { detail: number }) {
    const dialog = dialogRef.current;
    if (!dialog) return;
    // Safari draws the focus ring whenever script moves focus, even after a tap.
    // A pointer open (click detail > 0) hides the ring until the first key press;
    // Enter/Space on the trigger (detail 0) keeps it, so keyboard users still see it.
    dialog.toggleAttribute("data-pointer-open", (event?.detail ?? 0) > 0);
    // Keep React state aligned with the native dialog: an outside/Escape close can
    // leave open=true for a tick, or reopen while drawerOpen is still false.
    if (dialog.open) {
      if (!drawerOpen) {
        setDrawerOpen(true);
        closeRef.current?.focus();
      }
      return;
    }
    openedLocationRef.current = window.location.pathname + window.location.search;
    // Defer showModal until after the opening click/tap finishes. The drawer is
    // fullscreen and its close control sits under the menu trigger; a same-tick
    // showModal lets the mouse click land on Chiudi and dismiss immediately
    // (touch paths often avoid that retarget).
    window.setTimeout(() => {
      if (!dialog.isConnected || dialog.open) return;
      // Measured before the modal hides the page scrollbar; globals.css pads body by it.
      const root = document.documentElement;
      root.style.setProperty("--scrollbar-width", `${window.innerWidth - root.clientWidth}px`);
      dialog.showModal();
      setDrawerOpen(true);
      closeRef.current?.focus();
    }, 0);
  }

  useEffect(() => {
    // Also close on history navigation, without closing on the first query sync.
    if (dialogRef.current?.open && openedLocationRef.current !== window.location.pathname + window.location.search) {
      dialogRef.current.close();
    }
  }, [pathname, currentSearch]);

  return (
    <>
      <header className="site-header">
        <div className="shell header-inner">
          <button type="button" className="navigation-button mobile-menu-trigger" ref={mobileTriggerRef}
            aria-label="Apri menu di navigazione" aria-controls="mobile-navigation" aria-expanded={drawerOpen}
            aria-haspopup="dialog" onClick={openDrawer}
            onKeyDown={(event) => event.currentTarget.removeAttribute("data-pointer-focus")}
            onBlur={(event) => event.currentTarget.removeAttribute("data-pointer-focus")}>
            <Icon name="menu" size={22} />
          </button>
          <IntentLink href="/" className="brand" aria-label="DVNS, Dove vanno i nostri soldi, home">
            <BrandMark className="brand-mark" size={38} />
            <span className="brand-text"><strong>DVNS</strong></span>
          </IntentLink>
          {/* /cerca has its own search form: no second box above it. */}
          {pathname === "/cerca" ? null : <HeaderSearch />}
          {/* The home has the section bar right below: no second set of links in the header. */}
          {pathname === "/" ? null : (
            <nav className="home-header-links" aria-label="Sezioni del sito">
              <IntentLink href="/#analisi">Analisi</IntentLink>
              <IntentLink href="/#esplora">Esplora i dati</IntentLink>
            </nav>
          )}
          <div className="header-actions">
            <a href={NEWSLETTER_URL} target="_blank" rel="noopener noreferrer"
              className="header-action header-action-icon header-action-newsletter"
              aria-label="Iscriviti alla newsletter (nuova scheda)" title="Iscriviti alla newsletter">
              <Icon name="mail" size={20} />
              <span>Newsletter</span>
            </a>
            {forum && (
              <a href={forum} className="header-action header-action-icon header-action-newsletter" aria-label="Forum" title="Forum">
                <Icon name="chat" size={20} />
                <span>Forum</span>
              </a>
            )}
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </div>
      </header>
      {pathname === "/" && <QuickSections onOpenAll={openDrawer} />}
      <dialog id="mobile-navigation" className="mobile-navigation" ref={dialogRef} aria-labelledby="mobile-navigation-title"
        // The previous close event can arrive after the drawer has reopened.
        onClose={(event) => setDrawerOpen(event.currentTarget.open)}
        onKeyDown={(event) => {
          event.currentTarget.removeAttribute("data-pointer-open");
          if (event.key !== "Tab") return;
          const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')]
            .filter((node) => node.getClientRects().length > 0);
          const first = controls[0];
          const last = controls.at(-1);
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }}
        onPointerDown={(event) => { backdropPointerRef.current = event.target === event.currentTarget; }}
        onClick={(event) => {
          if (backdropPointerRef.current && event.target === event.currentTarget) closeDrawer();
          backdropPointerRef.current = false;
        }}>
        <div className="mobile-navigation-panel">
          <div className="sidebar-toolbar">
            <h2 id="mobile-navigation-title"><BrandMark size={30} /> Menu<span className="sr-only"> del sito</span></h2>
            <button type="button" className="navigation-button" ref={closeRef} aria-label="Chiudi menu di navigazione" onClick={closeDrawer}>
              <Icon name="close" size={22} />
            </button>
          </div>
          {/* Keep the nav mounted while the dialog is closed so section-active
              markers stay queryable and showModal does not wait on a re-render. */}
          <NavigationLinks id="mobile-navigation-links" forum={forum} pathname={pathname} currentSearch={currentSearch} onNavigate={closeDrawer} />
          <nav className="navigation-tools" aria-label="Strumenti del progetto">
            <a href={NEWSLETTER_URL} target="_blank" rel="noopener noreferrer" aria-label="Iscriviti alla newsletter (nuova scheda)">
              <Icon name="mail" />Newsletter
            </a>
            <IntentLink href="/mcp" onNavigate={closeDrawer} aria-label="Accesso MCP" aria-current={pathname === "/mcp" ? "page" : undefined}>
              <Icon name="key" />MCP
            </IntentLink>
            {/* Phones drop the header GitHub icon to free a slot; the menu keeps it reachable. */}
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" aria-label="Codice su GitHub (nuova scheda)">
              <BrandIcon name="github" />GitHub
            </a>
          </nav>
          <div className="sidebar-callout"><ReportProblemButton variant="sidebar" onOpen={closeDrawer} restoreFocusRef={mobileTriggerRef} /></div>
        </div>
      </dialog>
    </>
  );
}
