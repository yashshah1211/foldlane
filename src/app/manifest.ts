import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "Foldlane · Demo wallet", short_name: "Foldlane",
    description: "Your simulated payments, spaces and savings in one local wallet.",
    start_url: "/", scope: "/", display: "standalone", background_color: "#f7f6ed",
    theme_color: "#164332", lang: "en-IN",
    icons: [
      { src: "/brand/icon-192.png", type: "image/png", sizes: "192x192", purpose: "any" },
      { src: "/brand/icon-512.png", type: "image/png", sizes: "512x512", purpose: "any" },
      { src: "/brand/maskable-512.png", type: "image/png", sizes: "512x512", purpose: "maskable" }
    ]
  };
}
