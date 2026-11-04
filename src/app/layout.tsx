import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  // "optional": no late font swap, so the first paint is the final paint (better LCP on 3G).
  display: "optional",
  preload: false,
  variable: "--font-jakarta",
  weight: ["400", "600", "800"],
});

export const metadata: Metadata = {
  title: { default: "Love & Money Awards", template: "%s · Love & Money Awards" },
  description: "Vote for the Love & Money award winners.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#4a0f2c" },
    { media: "(prefers-color-scheme: dark)", color: "#140a10" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={jakarta.variable}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
