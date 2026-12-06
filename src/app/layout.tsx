import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import WorkerRegistration from "../platform/WorkerRegistration";
import { appearanceBootstrap } from "../platform/appearance";
import "../ui/paper-tokens.css";

export const metadata: Metadata = {
  title: { default: "Foldlane · Your wallet", template: "%s · Foldlane" },
  description: "A local digital payments demonstration with shared expenses and savings.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/brand/mark.svg", apple: "/brand/icon-192.png" },
  appleWebApp: { capable: true, title: "Foldlane", statusBarStyle: "default" }
};

export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f7f6ed" }, { media: "(prefers-color-scheme: dark)", color: "#172820" }]
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en-IN" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{__html:appearanceBootstrap}}/></head>
    <body style={{margin:0}}>{children}<WorkerRegistration/></body>
  </html>;
}
