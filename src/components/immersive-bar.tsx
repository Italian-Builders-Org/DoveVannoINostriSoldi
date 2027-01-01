import type { ReactNode } from "react";
import Image from "next/image";
import { BrandMark } from "@/components/brand-mark";
import { Icon } from "@/components/icons";
import { ImmersiveBackLink } from "@/components/immersive-back-link";
import { ImmersiveMenus } from "@/components/immersive-menus";
export { ImmersiveCrumb } from "@/components/immersive-crumb";
import { SitePageLink } from "@/components/site-page-link";
import { LanguageToggle } from "@/components/language-toggle";
import { ThemeToggle } from "@/components/theme-toggle";
import { IMMERSIVE_MAPS, type ImmersiveMapId } from "@/lib/immersive-maps";

type ImmersiveBarProps = Readonly<{
  map: ImmersiveMapId;
  /** A deeper place inside the map, after its name (an `ImmersiveCrumb`): «Confronta», «Tempo reale · Roma». */
  crumb?: ReactNode;
  /** Controls that belong in the bar itself, between the name and the actions (the Comuni search). */
  tools?: ReactNode;
  /** The map's own actions, before «Fonti e limiti». */
  actions?: ReactNode;
  sourcesTitle: string;
  /** Body of the «Fonti e limiti» panel, after its title. */
  sources: ReactNode;
}>;

/**
 * The one bar of every full-screen map: the site
 * mark, the map's name (which opens the list of maps), the map's own controls,
 * «Fonti e limiti», the way back to the site and the theme. Same ground, rule,
 * type and header actions as the site header, so the maps read as the site.
 */
export function ImmersiveBar({ map, crumb, tools, actions, sourcesTitle, sources }: ImmersiveBarProps) {
  const current = IMMERSIVE_MAPS.find((item) => item.id === map) ?? IMMERSIVE_MAPS[0];
  return (
    <header className="immersive-bar">
      <div className="immersive-bar-brand">
        {/* Hard navigation: a soft one from an immersive shell can leave the site without its menu. */}
        <SitePageLink className="immersive-bar-home" href="/" aria-label="DoveVannoINostriSoldi, pagina iniziale">
          <BrandMark className="immersive-brand-mark" size={36} />
          <span className="immersive-bar-word" aria-hidden="true">DVNS</span>
        </SitePageLink>
        <span className="immersive-bar-rule" aria-hidden="true" />
        <details className="immersive-menu immersive-bar-maps" data-immersive-menu="">
          <summary className="immersive-bar-title">
            <span className="immersive-bar-title-long">{current.title}</span>
            <span className="immersive-bar-title-short">{current.short}</span>
          </summary>
          <div className="immersive-panel immersive-panel-start">
            <p className="immersive-panel-label">Le mappe</p>
            <ul className="immersive-map-list">
              {IMMERSIVE_MAPS.map((item) => (
                <li key={item.id}>
                  <SitePageLink href={item.href} aria-current={item.id === map ? "page" : undefined}>
                    <Image src={item.image} alt="" width={48} height={48} />
                    <span>
                      <strong>{item.title}</strong>
                      <small>{item.text}</small>
                    </span>
                    <Icon name={item.id === map ? "check" : "chevron-right"} size={18} />
                  </SitePageLink>
                </li>
              ))}
            </ul>
          </div>
        </details>
        {crumb}
      </div>
      {tools || actions ? (
        <div className="immersive-bar-controls">
          {tools ? <div className="immersive-bar-tools">{tools}</div> : null}
          {actions ? <div className="immersive-bar-actions">{actions}</div> : null}
        </div>
      ) : null}
      {/* On phones these stay on the first row: «Fonti e limiti» becomes the info glyph,
          like the site header's icon controls, so the second row holds only the map's own. */}
      <div className="immersive-bar-utilities">
        <details className="immersive-menu" data-immersive-menu="">
          <summary className="header-action immersive-bar-summary" aria-label="Fonti e limiti">
            <Icon className="immersive-bar-info" name="info" size={18} />
            <span className="immersive-bar-label">Fonti e limiti</span>
          </summary>
          <div className="immersive-panel">
            <h2>{sourcesTitle}</h2>
            {sources}
          </div>
        </details>
        <ImmersiveBackLink />
        <ThemeToggle />
        <LanguageToggle />
      </div>
      <ImmersiveMenus />
    </header>
  );
}
