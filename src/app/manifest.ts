import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Pravinkumar G. Vora School",
    short_name: "PGV School",
    description: "Attendance alerts, notices and more for parents and teachers.",
    start_url: "/login",
    display: "standalone",
    background_color: "#F4F6FA",
    theme_color: "#234E9A",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
