import Page, { generateMetadata } from "@/app/studi/dvns-law/page";

export { generateMetadata };

// Published findings change when the study is re-run; align ISR with the store TTL.
export const revalidate = 21_600;

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function SnapshotDvnsLawPage(props: PageProps) {
  return Page(props);
}