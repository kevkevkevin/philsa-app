import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PHILSA · Pickleball in Jeddah",
  description: "Find pickleball courts, host open play and set up doubles matches with PHILSA Racquet Club in Jeddah.",
  manifest: "/app.webmanifest",
  icons: { icon: "/images/app-192.png", apple: "/images/app-192.png" },
  appleWebApp: { capable: true, title: "PHILSA", statusBarStyle: "default" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#eaf4ff" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
