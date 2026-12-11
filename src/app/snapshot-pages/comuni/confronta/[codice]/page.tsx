import Page from "@/app/comuni/confronta/page";
export { metadata } from "@/app/comuni/confronta/page";

// Only `/comuni/confronta?ente=CODE` lands here: the Comune travels in the path
// because an ISR page cannot read searchParams without turning dynamic again.
// Peer filters and `con` stay on the dynamic route. Populate only visited Comuni.
export const revalidate = 21_600;
export function generateStaticParams() { return []; }

export default async function SnapshotComparePage({ params }: { params: Promise<{ codice: string }> }) {
  const { codice } = await params;
  return Page({ searchParams: Promise.resolve({ ente: codice }) });
}
