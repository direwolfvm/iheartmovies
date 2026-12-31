import type { Metadata, Viewport } from "next";
import { Fredoka, Nunito } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const display = Fredoka({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-display" });
const body = Nunito({ subsets: ["latin"], weight: ["500", "700", "800"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "I ♥ Movies",
  description: "Our family list of movies and shows: what we have seen and what is next.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#FFFCF5" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
