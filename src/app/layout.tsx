import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ui/toast";

export const metadata: Metadata = {
  title: {
    default: "LinkScope - smart link intelligence",
    template: "%s · LinkScope",
  },
  description:
    "Save, shorten, check and measure every link in one place. Metadata extraction, broken-link monitoring and privacy-first analytics.",
  applicationName: "LinkScope",
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f8fb" },
    { media: "(prefers-color-scheme: dark)", color: "#070b12" },
  ],
};

const themeScript = `(function(){try{var s=localStorage.getItem("ls-theme");var m=window.matchMedia("(prefers-color-scheme: dark)").matches;if(s==="dark"||(!s&&m)){document.documentElement.classList.add("dark")}}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
