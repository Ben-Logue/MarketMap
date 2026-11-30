import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MarketMap",
  description: "A private dashboard for market research, watchlists and company news.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
