import type { Metadata } from "next";
import { notFound } from "next/navigation";
import EditorialTopicPage from "@/components/editorial-topic-page";
import { getEditorialTopic, getEditorialTopics } from "@/lib/integrated-editorial";
import { editorialTopicMetadata } from "@/lib/editorial-page-metadata";

export const dynamicParams = false;

export function generateStaticParams() {
  return getEditorialTopics("incarichi").map((topic) => ({ topic: topic.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ topic: string }> }): Promise<Metadata> {
  const { topic: slug } = await params;
  const topic = getEditorialTopic("incarichi", slug);
  if (!topic) return {};
  return editorialTopicMetadata("incarichi", slug);
}

export default async function AppointmentsTopicRoute({ params }: { params: Promise<{ topic: string }> }) {
  const { topic: slug } = await params;
  const topic = getEditorialTopic("incarichi", slug);
  if (!topic) notFound();
  return <EditorialTopicPage topic={topic} />;
}
