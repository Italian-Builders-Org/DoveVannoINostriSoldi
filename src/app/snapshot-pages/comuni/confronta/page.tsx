import Page from "@/app/comuni/confronta/page";
export { metadata } from "@/app/comuni/confronta/page";

// SIOPE/OpenCivitas slices ship with the deployment; peer filters are resolved in memory.
export const revalidate = 21_600;

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function SnapshotComparePage(props: PageProps) {
  return Page(props);
}