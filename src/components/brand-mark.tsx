import { markGeometry, opticForSize, type MarkOptic } from "@/lib/brand/mark";

const GEOMETRY = {
  display: markGeometry("display"),
  text: markGeometry("text"),
  micro: markGeometry("micro"),
} as const;

/**
 * The DVNS mark drawn inline, so it follows the theme: stem and wedges use
 * the current text colour, the first wedge the site accent. The optical size
 * (wedge count, cut width) is chosen from the rendered height in pixels.
 * Decorative by default: the surrounding link or label names the site.
 */
export function BrandMark({ size, className, optic }: { size: number; className?: string; optic?: MarkOptic }) {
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
      <path d={geometry.stem} fill="currentColor" />
      {geometry.segments.map((segment) => (
        <path key={segment.code} d={segment.d} fill="currentColor" style={segment.accent ? { fill: "var(--color-accent)" } : undefined} />
      ))}
    </svg>
  );
}
