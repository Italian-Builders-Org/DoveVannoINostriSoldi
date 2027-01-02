import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { GoogleAnalytics } from "@/components/google-analytics";
import { ChromeUnlessImmersive, ImmersiveDocumentFlag } from "@/components/immersive-chrome";
import { IMMERSIVE_INIT_SCRIPT } from "@/lib/politici-immersive";
import { LANGUAGE_INIT_SCRIPT } from "@/lib/i18n/language";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import { Navigation } from "@/components/navigation";
import { ItalianOnlyNotice } from "@/components/language-notice";
import { PageLanguage } from "@/components/page-language";
import { SectionContinue } from "@/components/section-continue";
import { SectionNav } from "@/components/section-nav";
import { SiteFooterShell } from "@/components/site-footer-shell";
import { SiteGlobalJsonLd } from "@/components/site-global-json-ld";
import { forumUrl } from "@/lib/site";
import { ROOT_SITE_METADATA } from "@/lib/page-metadata";
import "./design-system.css";
import "./globals.css";

const geist = Geist({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-geist",
});

export const metadata: Metadata = {
  ...ROOT_SITE_METADATA,
  title: {
    default: "DoveVannoINostriSoldi",
    template: "%s · DoveVannoINostriSoldi",
  },
  description:
    "Dati pubblici italiani spiegati in modo semplice, con la fonte sempre a portata di mano. Include un simulatore di riallocazione della Legge di Bilancio sullo stanziamento OpenBDAP, non sulla cassa.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "light dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="it"
      className={geist.variable}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        {/* Inline in <head>: devono girare anche se i bundle esterni sono bloccati. */}
        <script dangerouslySetInnerHTML={{ __html: IMMERSIVE_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: LANGUAGE_INIT_SCRIPT }} />
      </head>
      <body>
        <SiteGlobalJsonLd />
        <GoogleAnalytics />
        <ImmersiveDocumentFlag />
        <PageLanguage />
        <a className="skip-link" href="#contenuto-principale">Salta al contenuto principale</a>
        {/* Keep wrappers mounted so soft navigation can restore site chrome. */}
        <ChromeUnlessImmersive>
          <Navigation forum={forumUrl()} />
        </ChromeUnlessImmersive>
        <div className="site-content">
          <ChromeUnlessImmersive>
            <SectionNav />
          </ChromeUnlessImmersive>
          <ItalianOnlyNotice />
          <div id="contenuto-principale" tabIndex={-1}>{children}</div>
          <ChromeUnlessImmersive>
            <SectionContinue forum={forumUrl()} />
            <SiteFooterShell forum={forumUrl()} />
          </ChromeUnlessImmersive>
        </div>
      </body>
    </html>
  );
}
