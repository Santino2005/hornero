import type { Metadata, Viewport } from "next";
import { Asap, Sansita } from "next/font/google";
import "./globals.css";

const display = Sansita({ subsets: ["latin"], weight: ["700", "800"], variable: "--display" });
const text = Asap({ subsets: ["latin"], variable: "--text" });

export const metadata: Metadata = {
  title: "Hornero: guitarra criolla en un año",
  description: "Prácticas diarias de 15, 30 o 60 minutos para aprender guitarra criolla por tu cuenta.",
  manifest: "/manifest.webmanifest",
  icons: { apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Hornero" },
};
export const viewport: Viewport = { themeColor: "#f7ead0" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="es-AR" className={`${display.variable} ${text.variable}`}><body>{children}</body></html>;
}
