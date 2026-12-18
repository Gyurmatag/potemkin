import type { Metadata, Viewport } from "next";
import { SiteHeader } from "@/components/site-header";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { site } from "@/lib/site";
import "./globals.css";

// System fonts only (app/tokens.css): no web font download, the platform's own optical sizes.

export const metadata: Metadata = {
  title: { default: site.projectName, template: `%s · ${site.projectName}` },
  description: site.tagline,
  icons: { icon: [{ url: "/favicon.svg", type: "image/svg+xml" }] },
};

export const viewport: Viewport = { themeColor: "#070912", colorScheme: "dark", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-dvh">
        <TooltipProvider>
          <SiteHeader />
          {children}
          <Toaster theme="dark" position="bottom-center" />
        </TooltipProvider>
      </body>
    </html>
  );
}
