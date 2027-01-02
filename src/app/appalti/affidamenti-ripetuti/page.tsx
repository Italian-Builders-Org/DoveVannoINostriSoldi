import { metadati, VistaAppalti } from "@/components/dvns-appalti/viste";
import { leggiRipetuti, type Parametri } from "@/lib/dvns-appalti/ricerca";

export const maxDuration = 15;
type Props = { searchParams: Promise<Parametri> };

export async function generateMetadata({ searchParams }: Props) {
  const base = metadati("affidamenti-ripetuti");
  return Object.keys(leggiRipetuti(await searchParams)).length ? { ...base, robots: { index: false, follow: false } } : base;
}

export default async function Page({ searchParams }: Props) {
  return <VistaAppalti vista="affidamenti-ripetuti" sp={await searchParams} />;
}
