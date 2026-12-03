import type { Metadata, Viewport } from "next";
import { Fraunces, Inter, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TopLoadingBar } from "@/components/loading-bar/top-loading-bar";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  axes: ["SOFT", "WONK"],
});
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Bren Raphael's | Human Resource Management System",
  description: "Human Resource Management",
};

/** Desktop layout everywhere: phones render the 1280px (Tailwind `xl`) page zoomed out, not the mobile layout. */
// `initialScale: undefined` drops the `initial-scale=1` Next adds, so phones fit the page to the screen instead of scrolling sideways.
export const viewport: Viewport = { width: 1280, initialScale: undefined };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${fraunces.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-screen bg-background text-foreground font-sans">
        <TopLoadingBar />
        {children}
        <Toaster />
      </body>
    </html>
  );
}
