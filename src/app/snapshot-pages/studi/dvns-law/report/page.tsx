import Page from "@/app/studi/dvns-law/report/page";
export { metadata } from "@/app/studi/dvns-law/report/page";

export const revalidate = 21_600;

export default function SnapshotDvnsLawReportPage() {
  return Page();
}