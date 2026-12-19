import { JsonLd } from "@/components/json-ld";
import { siteWideStructuredData } from "@/lib/page-metadata";

export function SiteGlobalJsonLd() {
  return <JsonLd data={siteWideStructuredData()} />;
}