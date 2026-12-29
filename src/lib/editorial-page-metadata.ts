import type { Metadata } from "next";
import { getEditorialTopic, type EditorialTopic } from "@/lib/integrated-editorial";
import { publicPageMetadata, type PublicPagePath } from "@/lib/page-metadata";

const SECTION_HUB: Record<EditorialTopic["section"], { path: PublicPagePath; label: string }> = {
  appalti: { path: "/appalti", label: "Appalti pubblici" },
  incarichi: { path: "/incarichi", label: "Incarichi" },
  spese: { path: "/spese", label: "Soldi" },
  controlli: { path: "/controlli", label: "Controlli" },
  trasparenza: { path: "/trasparenza", label: "Trasparenza" },
  confronti: { path: "/confronti", label: "Confronti" },
};

export function editorialTopicMetadata(
  section: EditorialTopic["section"],
  slug: string,
): Metadata {
  const topic = getEditorialTopic(section, slug);
  if (!topic) return {};
  const path = `/${section}/${slug}` as PublicPagePath;
  return publicPageMetadata({
    path,
    title: topic.title,
    description: topic.description,
  });
}

export function editorialSectionHub(section: EditorialTopic["section"]) {
  return SECTION_HUB[section];
}