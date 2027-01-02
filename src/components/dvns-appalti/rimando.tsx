import Link from "next/link";
import type { ReactNode } from "react";

import { Icon } from "@/components/icons";

import s from "./rimando.module.css";

/** Rimando a DVNS Appalti dalle pagine che esistevano già. */
export function Rimando({ href, titolo, children }: { href: string; titolo: string; children: ReactNode }) {
  return (
    <Link prefetch={false} href={href} className={s.rimando}>
      <Icon name="receipt" size={24} />
      <span><strong>{titolo}</strong><small>{children}</small></span>
      <Icon name="chevron-right" size={20} />
    </Link>
  );
}
