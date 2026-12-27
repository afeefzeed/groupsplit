import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "GroupSplit — Shared Expenses in LKR",
    short_name: "GroupSplit",
    description:
      "Split group bills, hangouts, and personal loans in Sri Lankan Rupees (LKR).",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#0b0f14",
    theme_color: "#0b0f14",
    orientation: "portrait",
    icons: [
      {
        src: "/brand/groupsplit-symbol.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/favicon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
