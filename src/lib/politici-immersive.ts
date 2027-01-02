import { publicSurfacePath } from "@/lib/snapshot-routing";
import { COMUNI_HOST } from "@/lib/comuni-host";
import { OS_HOST } from "@/lib/os/host";
import { POLITICI_HOST } from "@/lib/politici-host";

export type ImmersiveKind = "politici" | "comuni" | "mobilita" | "ex-ilva" | "ritardi-treni" | "os";

/** Full-screen maps and DVNS Forum have their own navigation. */
export function immersiveKind(
  pathname: string | null,
  hostname: string | null = null,
): ImmersiveKind | null {
  pathname = pathname === null ? null : publicSurfacePath(pathname);
  if (pathname === "/politici" || pathname === "/politici/") return "politici";
  if (pathname === "/comuni" || pathname === "/comuni/") return "comuni";
  // The compare view shares the immersive Comuni chrome.
  if (pathname === "/comuni/confronta" || pathname === "/comuni/confronta/") return "comuni";
  if (pathname === "/comuni/mappa" || pathname === "/comuni/mappa/") return "comuni";
  if (pathname === "/comuni/pagamenti" || pathname === "/comuni/pagamenti/") return "comuni";
  if (pathname === "/mappe/mobilita" || pathname === "/mappe/mobilita/") return "mobilita";
  if (pathname === "/mappe/ex-ilva" || pathname === "/mappe/ex-ilva/") return "ex-ilva";
  if (pathname === "/mappe/ritardi-treni" || pathname === "/mappe/ritardi-treni/") return "ritardi-treni";
  if (pathname === "/forum" || pathname?.startsWith("/forum/")) return "os";
  // Proxy rewrites subdomain `/` but the URL bar stays `/`.
  if (hostname === POLITICI_HOST && (pathname === "/" || pathname === "")) return "politici";
  if (hostname === COMUNI_HOST && (pathname === "/" || pathname === "")) return "comuni";
  if (hostname === OS_HOST && (pathname === "/" || pathname === "")) return "os";
  return null;
}

/** @deprecated Prefer immersiveKind; kept for atlas call sites and existing tests. */
export function isPoliticiImmersive(
  pathname: string | null,
  hostname: string | null = null,
): boolean {
  return immersiveKind(pathname, hostname) === "politici";
}

export function isComuniImmersive(
  pathname: string | null,
  hostname: string | null = null,
): boolean {
  return immersiveKind(pathname, hostname) === "comuni";
}

export function isImmersiveSurface(
  pathname: string | null,
  hostname: string | null = null,
): boolean {
  return immersiveKind(pathname, hostname) !== null;
}

// Runs before first paint; no request headers are needed by the shared layout.
export const IMMERSIVE_INIT_SCRIPT = `(() => {
  const path = location.pathname;
  const host = location.hostname;
  if (path === "/politici" || path === "/politici/"
    || (host === ${JSON.stringify(POLITICI_HOST)} && path === "/")) {
    document.documentElement.dataset.immersive = "politici";
  } else if (path === "/comuni" || path === "/comuni/" || path === "/comuni/mappa" || path === "/comuni/mappa/" || path === "/comuni/pagamenti" || path === "/comuni/pagamenti/" || /^\\/snapshot-pages\\/comuni\\/[A-Za-z0-9_]{1,100}$/.test(path)
    || (host === ${JSON.stringify(COMUNI_HOST)} && path === "/")) {
    document.documentElement.dataset.immersive = "comuni";
  } else if (path === "/mappe/mobilita" || path === "/mappe/mobilita/") {
    document.documentElement.dataset.immersive = "mobilita";
  } else if (path === "/mappe/ex-ilva" || path === "/mappe/ex-ilva/") {
    document.documentElement.dataset.immersive = "ex-ilva";
  } else if (path === "/mappe/ritardi-treni" || path === "/mappe/ritardi-treni/") {
    document.documentElement.dataset.immersive = "ritardi-treni";
  } else if (path === "/forum" || path.startsWith("/forum/")
    || (host === ${JSON.stringify(OS_HOST)} && path === "/")) {
    document.documentElement.dataset.immersive = "os";
  }
})();`;
