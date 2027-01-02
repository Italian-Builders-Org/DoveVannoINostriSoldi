import { metadati, VistaAppalti } from "@/components/dvns-appalti/viste";

export const metadata = metadati("metodo");
export const revalidate = 21_600;

export default function Page() {
  return <VistaAppalti vista="metodo" />;
}
