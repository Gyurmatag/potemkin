import { env } from "cloudflare:workers";
import type { Metadata, Viewport } from "next";
import { currentUser } from "@/lib/auth-user";
import { SiteHeader } from "@/components/site-header";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TheaterProvider } from "@/hooks/use-theater";
import { site } from "@/lib/site";
import "./globals.css";

// System fonts only (app/tokens.css): no web font download, the platform's own optical sizes.

export const metadata: Metadata = {
  title: { default: site.projectName, template: `%s · ${site.projectName}` },
  description: site.tagline,
  icons: { icon: [{ url: "/favicon.svg", type: "image/svg+xml" }] },
};

export const viewport: Viewport = { themeColor: "#ffffff", colorScheme: "light", width: "device-width", initialScale: 1 };

/** The chain the canaries and the ThreatLedger live on (the CHAIN_ID text binding). */
function chainId(): string | null {
  const value = (env as unknown as Record<string, unknown>).CHAIN_ID;
  return typeof value === "string" && value.length > 0 ? value : null;
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await currentUser().catch(() => null);
  const signedIn = user !== null;
  return (
    <html lang="en">
      <body className="min-h-dvh">
        <TooltipProvider>
          <TheaterProvider enabled={signedIn}>
            <SiteHeader user={user ? { email: user.email, name: user.name, operator: user.via === "passcode" } : null} chainId={chainId()} />
            {children}
          </TheaterProvider>
          <Toaster theme="light" position="bottom-center" />
        </TooltipProvider>
      </body>
    </html>
  );
}
