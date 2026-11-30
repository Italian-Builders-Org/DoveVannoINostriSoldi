import Image from "next/image";

/** The site mark beside "DVNS" in the immersive bars, so they carry the same brand as the site header. */
export function BrandMark() {
  return <Image className="immersive-brand-mark" src="/brand/dvns-mark-transparent.png" width={28} height={28} alt="" aria-hidden="true" />;
}
