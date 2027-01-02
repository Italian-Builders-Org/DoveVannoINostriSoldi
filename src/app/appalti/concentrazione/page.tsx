import { metadati, VistaAppalti } from "@/components/dvns-appalti/viste";

export const metadata = metadati("concentrazione");
export const revalidate = 21_600;

export default function Page() {
  return <VistaAppalti vista="concentrazione" />;
}
