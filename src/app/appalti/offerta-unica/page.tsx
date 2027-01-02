import { metadati, VistaAppalti } from "@/components/dvns-appalti/viste";

export const metadata = metadati("offerta-unica");
export const revalidate = 21_600;

export default function Page() {
  return <VistaAppalti vista="offerta-unica" />;
}
