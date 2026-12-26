import Page from "@/app/comuni/confronta/page";

export { metadata } from "@/app/comuni/confronta/page";

// Bare `/comuni/confronta` hub: same deployment snapshot as other default Comuni views.
export const revalidate = 21_600;
export function generateStaticParams() {
  return [];
}

export default async function SnapshotCompareHubPage() {
  return Page({ searchParams: Promise.resolve({}) });
}