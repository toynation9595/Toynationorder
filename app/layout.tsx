import type { Metadata, Viewport } from "next";
import { Fredoka, Inter } from "next/font/google";
import WebAnalytics from "@/components/WebAnalytics";
import "./globals.css";

const fredoka = Fredoka({ variable: "--font-fredoka", subsets: ["latin"] });
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Toy Nation – Toys & Seasonal Wholesale, Nashik",
  description: "Toy Nation wholesale catalogue and order portal. Toys & seasonal items, Ojhar, Nashik.",
  appleWebApp: { capable: true, title: "Toy Nation", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#5B3FA0" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${fredoka.variable} ${inter.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        {children}
        <WebAnalytics />
      </body>
    </html>
  );
}
