import Image from "next/image";
import manifest from "@/data/region-crests-manifest.json";
import styles from "./region-crest.module.css";

type ManifestEntry = {
  name: string;
  assetType?: "commons-crest" | "commons-regional-flag";
  assetLabel?: string;
  asset: string | null;
  sourcePage: string | null;
  license: string | null;
  licenseUrl?: string;
  author: string | null;
  attribution?: string;
  width?: number;
  height?: number;
};

const entries = manifest.regions as Record<string, ManifestEntry>;

export type RegionCrestProps = {
  /** ISTAT code from the regional source contract (01 to 20). */
  regionCode: string | null | undefined;
  /** Visible name used in the accessible label and fallback. */
  regionName?: string;
  size?: "sm" | "md";
  /** Use when the adjacent table or link already names the region. */
  decorative?: boolean;
  className?: string;
  /**
   * Image loading strategy. Lazy by default: some crests weigh hundreds of KB
   * and tables list twenty of them. A crest in the page header can ask for
   * "eager" so it shows with the title.
   */
  loading?: "eager" | "lazy";
};

export function RegionCrest({
  regionCode,
  regionName,
  size = "sm",
  decorative = false,
  className,
  loading = "lazy",
}: RegionCrestProps) {
  const entry = regionCode ? entries[regionCode] : undefined;
  const name = regionName ?? entry?.name ?? "regione";
  const symbolLabel = entry?.assetType === "commons-regional-flag" ? "Bandiera regionale" : "Stemma";
  const classes = [styles.crest, styles[size], className].filter(Boolean).join(" ");

  if (!entry?.asset || !entry.width || !entry.height) {
    return (
      <span
        className={[classes, styles.fallback].join(" ")}
        data-region-crest="fallback"
        data-region-code={regionCode ?? undefined}
        role={decorative ? undefined : "img"}
        aria-hidden={decorative ? true : undefined}
        aria-label={decorative ? undefined : "Stemma non disponibile per " + name}
      >
        {!decorative ? "n.d." : null}
      </span>
    );
  }

  return (
    <span
      className={classes}
      data-region-crest="local"
      data-region-code={regionCode}
      data-source-page={entry.sourcePage ?? undefined}
      data-license={entry.license ?? undefined}
      data-author={entry.author ?? undefined}
      data-region-crest-type={entry.assetType ?? undefined}
      title={entry.assetLabel ?? `${symbolLabel} di ${name}`}
    >
      <Image
        className={styles.image}
        src={entry.asset}
        width={entry.width}
        height={entry.height}
        alt={decorative ? "" : `${symbolLabel} di ${name}`}
        unoptimized
        loading={loading}
        decoding="async"
      />
    </span>
  );
}

export function RegionCrestAttribution() {
  return (
    <details className={styles.attribution} data-region-crest-attribution>
      <summary>Crediti degli stemmi</summary>
      <ul>{Object.entries(entries).map(([code, entry]) => <li key={code}>
        <a href={entry.sourcePage ?? manifest.catalogUrl} target="_blank" rel="noreferrer">{entry.name}</a>
        {entry.assetType === "commons-regional-flag" ? " (bandiera)" : ""} · {entry.attribution ?? entry.author} · {" "}
        {entry.licenseUrl ? <a href={entry.licenseUrl} target="_blank" rel="noreferrer">{entry.license}</a> : entry.license}
      </li>)}</ul>
    </details>
  );
}
