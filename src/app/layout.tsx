import type { Metadata, Viewport } from "next";
import { Noto_Sans_Devanagari } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { CaseProvider } from "@/components/case-context";
import { LocaleProvider } from "@/components/locale-context";
import { AppShell } from "@/components/shell";

const geist = localFont({ src: "./fonts/Geist-Variable.woff2", weight: "100 900", variable: "--font-geist", display: "swap" });

const notoSansDevanagari = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  weight: ["300", "400", "500"],
  variable: "--font-devanagari",
  display: "swap",
});

/** Sets the colour theme before the first paint, so the page never flashes the wrong one. */
const themeScript = `try{var t=localStorage.getItem("bs-theme");document.documentElement.dataset.theme=t==="dark"||t==="light"?t:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}catch(e){document.documentElement.dataset.theme="light"}`;

export const metadata: Metadata = {
  title: { default: "BhoomiSetu — Understand your land record", template: "%s | BhoomiSetu" },
  description: "BhoomiSetu reads your Khatiyan, Jamabandi and survey papers, lines up what each one says, and shows you where they disagree, with the exact source for every number.",
  applicationName: "BhoomiSetu",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${geist.variable} ${notoSansDevanagari.variable}`} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <LocaleProvider>
          <CaseProvider>
            <AppShell>{children}</AppShell>
          </CaseProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
