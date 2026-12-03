import type { ReactNode } from "react";
import { Icon } from "@/components/icons";

/** A deeper place inside a map, after the map's name in the bar. Hidden on phones, where the page title says it. */
export function ImmersiveCrumb({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <span className="immersive-bar-crumb">
      <Icon name="chevron-right" size={14} />
      {children}
    </span>
  );
}
