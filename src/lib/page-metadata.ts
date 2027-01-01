import type { Metadata } from "next";
import { PUBLIC_SITE_URL, REPO_URL, SOCIAL_LINKS } from "@/lib/site";

export const SITE_NAME = "DoveVannoINostriSoldi";
export const DEFAULT_OG_IMAGE_PATH = "/brand/icon-1024.png";
export const TWITTER_SITE = "@DVNSoldi";

export type PublicPagePath = "/" | `/${string}`;

function absoluteUrl(path: PublicPagePath): string {
  if (path === "/") return PUBLIC_SITE_URL;
  return `${PUBLIC_SITE_URL}${path}`;
}

function resolveTitle(metadata: Metadata): string | undefined {
  if (!metadata.title) return undefined;
  if (typeof metadata.title === "string") return metadata.title;
  if ("absolute" in metadata.title && metadata.title.absolute) return metadata.title.absolute;
  if ("default" in metadata.title && metadata.title.default) return metadata.title.default;
  return undefined;
}

function resolveDescription(metadata: Metadata): string | undefined {
  return typeof metadata.description === "string" ? metadata.description : undefined;
}

function isArticleOpenGraph(openGraph: Metadata["openGraph"]): boolean {
  return (
    typeof openGraph === "object" &&
    openGraph !== null &&
    !Array.isArray(openGraph) &&
    "type" in openGraph &&
    openGraph.type === "article"
  );
}

/** Default Open Graph preview shared by pages without a custom hero image. */
export const DEFAULT_OPEN_GRAPH_IMAGE = {
  url: DEFAULT_OG_IMAGE_PATH,
  width: 1024,
  height: 1024,
  alt: "DoveVannoINostriSoldi: dati pubblici italiani verificabili",
} as const;

/** Metadata applied once in the root layout (metadataBase, site-wide OG/Twitter defaults). */
export const ROOT_SITE_METADATA: Metadata = {
  metadataBase: new URL(PUBLIC_SITE_URL),
  applicationName: SITE_NAME,
  category: "civic",
  creator: SITE_NAME,
  publisher: SITE_NAME,
  authors: [{ name: SITE_NAME, url: PUBLIC_SITE_URL }],
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  openGraph: {
    type: "website",
    locale: "it_IT",
    siteName: SITE_NAME,
    images: [DEFAULT_OPEN_GRAPH_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    site: TWITTER_SITE,
    creator: TWITTER_SITE,
  },
  other: {
    "twitter:image": DEFAULT_OG_IMAGE_PATH,
  },
};

export type PublicPageMetadataInput = {
  path: PublicPagePath;
  title?: Metadata["title"];
  description?: string;
  /** When set, overrides openGraph.type (for example `article` on studi). */
  openGraphType?: "website" | "article";
  /** Absolute or site-relative hero for Open Graph / Twitter on this page. */
  image?: string;
  robots?: Metadata["robots"];
  alternates?: Metadata["alternates"];
  authors?: Metadata["authors"];
  openGraph?: Metadata["openGraph"];
  twitter?: Metadata["twitter"];
};

/** Canonical public-page metadata: HTTPS canonical, Open Graph, Twitter, merged with any existing fields. */
export function publicPageMetadata(input: PublicPageMetadataInput): Metadata {
  const {
    path,
    title,
    description,
    openGraphType: requestedOpenGraphType,
    image,
    robots,
    alternates,
    authors,
    openGraph,
    twitter,
  } = input;
  const openGraphType = requestedOpenGraphType ?? (isArticleOpenGraph(openGraph) ? "article" : "website");
  const canonical = absoluteUrl(path);
  const base: Metadata = { title, description, robots, authors };
  const pageTitle = resolveTitle(base) ?? (typeof title === "string" ? title : undefined);
  const pageDescription = description ?? resolveDescription(base);
  const ogImage = image
    ? { url: image.startsWith("http") ? image : image, alt: pageTitle ?? SITE_NAME }
    : DEFAULT_OPEN_GRAPH_IMAGE;

  return {
    ...base,
    alternates: {
      ...alternates,
      canonical: alternates?.canonical ?? canonical,
    },
    openGraph: {
      type: openGraphType,
      locale: "it_IT",
      siteName: SITE_NAME,
      url: canonical,
      ...(pageTitle ? { title: pageTitle } : {}),
      ...(pageDescription ? { description: pageDescription } : {}),
      images: [ogImage],
      ...openGraph,
    },
    twitter: {
      card: "summary_large_image",
      site: TWITTER_SITE,
      ...(pageTitle ? { title: pageTitle } : {}),
      ...(pageDescription ? { description: pageDescription } : {}),
      ...twitter,
    },
    // The root layout sets twitter:image to the logo: a page with its own image replaces it.
    ...(image ? { other: { "twitter:image": new URL(image, PUBLIC_SITE_URL).toString() } } : {}),
  };
}

/** Merge SEO fields onto metadata returned from generateMetadata without dropping page-specific robots or OG overrides. */
export function mergePublicPageMetadata(path: PublicPagePath, metadata: Metadata): Metadata {
  if (Object.keys(metadata).length === 0) return metadata;
  const merged = publicPageMetadata({
    path,
    title: metadata.title,
    description: resolveDescription(metadata),
    robots: metadata.robots,
    alternates: metadata.alternates,
    authors: metadata.authors,
    openGraph: typeof metadata.openGraph === "object" ? metadata.openGraph : undefined,
    twitter: typeof metadata.twitter === "object" ? metadata.twitter : undefined,
    openGraphType: isArticleOpenGraph(metadata.openGraph) ? "article" : "website",
  });
  return {
    ...metadata,
    ...merged,
    alternates: {
      ...metadata.alternates,
      ...merged.alternates,
      canonical: metadata.alternates?.canonical ?? merged.alternates?.canonical,
    },
    openGraph: {
      ...(typeof merged.openGraph === "object" && !Array.isArray(merged.openGraph) ? merged.openGraph : {}),
      ...(typeof metadata.openGraph === "object" && !Array.isArray(metadata.openGraph) ? metadata.openGraph : {}),
    },
    twitter: {
      ...(typeof merged.twitter === "object" ? merged.twitter : {}),
      ...(typeof metadata.twitter === "object" ? metadata.twitter : {}),
    },
  };
}

/** JSON-LD nodes for the global site chrome (WebSite + civic Organization). */
export function siteWideStructuredData() {
  const sameAs = SOCIAL_LINKS.map((link) => link.href);
  return [
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE_NAME,
      alternateName: "Dove vanno i nostri soldi",
      url: PUBLIC_SITE_URL,
      inLanguage: "it-IT",
      description:
        "Dati pubblici italiani su spesa, enti, territori e appalti, con fonte e perimetro sempre visibili.",
      publisher: { "@id": `${PUBLIC_SITE_URL}/#organization` },
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: `${PUBLIC_SITE_URL}/cerca?q={search_term_string}`,
        },
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      "@id": `${PUBLIC_SITE_URL}/#organization`,
      name: SITE_NAME,
      url: PUBLIC_SITE_URL,
      logo: `${PUBLIC_SITE_URL}${DEFAULT_OG_IMAGE_PATH}`,
      sameAs: [...sameAs, REPO_URL],
      description:
        "Progetto civico open source che rende leggibili e verificabili i dati della spesa pubblica italiana.",
    },
  ] as const;
}

export type BreadcrumbItem = Readonly<{ name: string; path?: PublicPagePath }>;

export function breadcrumbStructuredData(items: readonly BreadcrumbItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      ...(item.path
        ? { item: item.path === "/" ? PUBLIC_SITE_URL : absoluteUrl(item.path) }
        : {}),
    })),
  };
}

export function articleStructuredData(input: {
  path: PublicPagePath;
  headline: string;
  description: string;
  datePublished?: string;
  dateModified?: string;
  authorName?: string;
}) {
  const url = absoluteUrl(input.path);
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: input.headline,
    description: input.description,
    inLanguage: "it-IT",
    mainEntityOfPage: url,
    url,
    ...(input.datePublished ? { datePublished: input.datePublished } : {}),
    ...(input.dateModified ? { dateModified: input.dateModified } : {}),
    author: {
      "@type": "Organization",
      name: input.authorName ?? SITE_NAME,
      url: PUBLIC_SITE_URL,
    },
    publisher: {
      "@type": "Organization",
      name: SITE_NAME,
      logo: {
        "@type": "ImageObject",
        url: `${PUBLIC_SITE_URL}${DEFAULT_OG_IMAGE_PATH}`,
      },
    },
  };
}

export function datasetStructuredData(input: {
  path: PublicPagePath;
  name: string;
  description: string;
  licenseUrl?: string;
  sameAs?: readonly string[];
}) {
  return {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: input.name,
    description: input.description,
    url: absoluteUrl(input.path),
    inLanguage: "it-IT",
    creator: {
      "@type": "Organization",
      name: SITE_NAME,
      url: PUBLIC_SITE_URL,
    },
    ...(input.licenseUrl ? { license: input.licenseUrl } : {}),
    ...(input.sameAs?.length ? { sameAs: [...input.sameAs] } : {}),
  };
}