import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { SiteNav } from "../components/site-nav";
import { SiteFooter } from "../components/site-footer";
import { RouteFade } from "../components/route-fade";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "NowMall",
  description: "NowMall — thương mại điện tử tích hợp livestream",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="vi"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-zinc-50 text-zinc-900 dark:bg-black dark:text-zinc-50">
        <Providers>
          <SiteNav />
          <main className="flex-1">
            <RouteFade>{children}</RouteFade>
          </main>
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}
