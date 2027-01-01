import { UiAgent } from "@/components/ui-agent";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
import "@/globals.css";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <meta name="theme-color" media="(prefers-color-scheme: light)" content="#eadfcf" />
      <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#211c17" />
      <UiAgent />
      <SiteHeader />
      <main id="main-content" className="site-main">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
