import type { MetadataRoute } from "next";

/** Lets a phone add the app to its home screen, opening straight on My Land. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/land",
    name: "BhoomiSetu: My Land",
    short_name: "My Land",
    description: "Your land records, their papers and the land itself on a map.",
    start_url: "/land",
    scope: "/",
    display: "standalone",
    background_color: "#E6E6E3",
    theme_color: "#1C1E1C",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
