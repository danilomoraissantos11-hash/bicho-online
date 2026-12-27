import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import "./globals.css";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import AgeGate from "@/components/AgeGate";
import { AGE_COOKIE } from "@/lib/auth";

export const metadata: Metadata = {
  title: {
    default: "Bicho Online · Jogo do Bicho com PIX",
    template: "%s · Bicho Online",
  },
  description:
    "Aposte no bicho com PIX, acompanhe os sorteios ao vivo e receba o prêmio direto no saldo. Conferência automática dos bilhetes. Exclusivo para maiores de 18 anos.",
  applicationName: "Bicho Online",
  authors: [{ name: "DMS PRODUÇÕES" }],
  creator: "DMS PRODUÇÕES",
  publisher: "DMS PRODUÇÕES",
  openGraph: {
    title: "Bicho Online · Jogo do Bicho com PIX",
    description:
      "Resultados oficiais das bancas do Rio e do Ceará, 25 bichos, depósito e saque por PIX e conferência automática dos bilhetes.",
    type: "website",
    locale: "pt_BR",
    siteName: "Bicho Online",
  },
  other: {
    copyright: `© ${new Date().getFullYear()} DMS PRODUÇÕES. Todos os direitos reservados.`,
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#07090b",
  width: "device-width",
  initialScale: 1,
  colorScheme: "dark",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const store = await cookies();
  const ageOk = store.get(AGE_COOKIE)?.value === "1";

  return (
    <html lang="pt-BR">
      <body className="min-h-screen antialiased">
        <SiteHeader />
        {children}
        <SiteFooter />
        {!ageOk && <AgeGate />}
      </body>
    </html>
  );
}
