import { BRAND_COLORS, markGeometry, opticForSize, type MarkOptic } from "@/lib/brand/mark";

const GEOMETRY = {
  display: markGeometry("display"),
  text: markGeometry("text"),
  micro: markGeometry("micro"),
} as const;

/**
 * The DVNS mark drawn inline in the brand colours, which hold on both themes
 * (see BRAND_COLORS): green stem and wedges, red first wedge. The optical
 * size (wedge count, cut width) is chosen from the rendered height in pixels.
 * With `mono` it takes the text colour around it, in one colour.
 * Decorative by default: the surrounding link or label names the site.
 */
export function BrandMark({ size, className, optic, mono = false }: { size: number; className?: string; optic?: MarkOptic; mono?: boolean }) {
  const geometry = GEOMETRY[optic ?? opticForSize(size)];
  return (
    <svg
      className={className}
      width={(size * geometry.width) / geometry.height}
      height={size}
      viewBox={`0 0 ${geometry.width} ${geometry.height}`}
      aria-hidden="true"
      focusable="false"
    >
      <path d={geometry.stem} fill={mono ? "currentColor" : BRAND_COLORS.green} />
      {geometry.segments.map((segment) => (
        <path key={segment.code} d={segment.d} fill={mono ? "currentColor" : segment.accent ? BRAND_COLORS.red : BRAND_COLORS.green} />
      ))}
    </svg>
  );
}
