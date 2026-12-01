import Image from "next/image";

/** The site mark beside "DVNS" in the immersive bars, so they carry the same brand as the site header. */
export function BrandMark() {
  return <Image className="immersive-brand-mark" src="/brand/dvns-mark-transparent.png" width={36} height={36} alt="" aria-hidden="true" />;
}
