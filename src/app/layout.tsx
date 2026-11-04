import type { Metadata } from "next";
import "./globals.css";
import { instrument, instrumentSerif } from "./fonts";

export const metadata: Metadata = {
  title: { default: "Treendr Chains", template: "%s · Treendr Chains" },
  description: "The prompt chains behind Treendr: the steps the AI follows to turn a photo of a tree into its dating profile.",
};

// Restores the chosen theme before the first paint, so there's no flash.
const THEME_SCRIPT = `try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${instrumentSerif.variable} ${instrument.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-svh flex-col">{children}</body>
    </html>
  );
}
