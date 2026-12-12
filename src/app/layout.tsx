import type { Metadata, Viewport } from "next";
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/poppins/700.css";
import "@fontsource/noto-sans-devanagari/400.css";
import "@fontsource/noto-sans-devanagari/600.css";
import "@fontsource/noto-sans-gujarati/400.css";
import "@fontsource/noto-sans-gujarati/600.css";
import "@fontsource/lora/600.css";
import "@fontsource/lora/700.css";
import "@fontsource/noto-serif-devanagari/600.css";
import "@fontsource/noto-serif-gujarati/600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Pravinkumar G. Vora School", template: "%s · PGV School" },
  description: "Pravinkumar G. Vora School, Mira Road (E), Thane: attendance, notices and parent app.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "PGV School", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#16306A", // School Blue deep (globals.css --sb-deep)
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  // The language of each screen is set on an inner element (lang="hi" / "gu") from the user's
  // saved preference; the root stays static so pages can stream.
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
