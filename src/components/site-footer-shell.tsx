"use client";

import { publicSurfacePath } from "@/lib/snapshot-routing";
import { usePathname } from "next/navigation";
import { SiteFooter } from "@/components/site-footer";

export function SiteFooterShell() {
  const pathname = publicSurfacePath(usePathname());
  const compact = pathname !== "/";
  return <SiteFooter variant={compact ? "compact" : "full"} />;
}