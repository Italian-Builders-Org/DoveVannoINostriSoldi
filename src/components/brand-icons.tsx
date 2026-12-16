import type { ComponentProps } from "react";
import {
  ChatGptIcon,
  ClaudeIcon,
  GithubIcon,
  InstagramIcon,
  NewTwitterIcon,
  ThreadsIcon,
  TiktokIcon,
  WhatsappIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

/**
 * Third-party brand marks. They stay with the Hugeicons outlines so the logos
 * remain recognisable; every other site icon comes from ./icons.
 */
const BRAND_ICONS = {
  chatgpt: ChatGptIcon,
  claude: ClaudeIcon,
  github: GithubIcon,
  threads: ThreadsIcon,
  instagram: InstagramIcon,
  tiktok: TiktokIcon,
  x: NewTwitterIcon,
  whatsapp: WhatsappIcon,
} as const;

export type BrandName = keyof typeof BRAND_ICONS;

type BrandIconProps = Omit<ComponentProps<typeof HugeiconsIcon>, "icon"> & { name: BrandName };

export function BrandIcon({ name, size = 20, strokeWidth = 1.75, ...rest }: BrandIconProps) {
  return <HugeiconsIcon icon={BRAND_ICONS[name]} size={size} strokeWidth={strokeWidth} aria-hidden="true" focusable="false" {...rest} />;
}
