import type { Metadata } from "next";
import { Inter, Outfit, Orbitron } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { CookieConsentBanner } from "@/components/cookie-consent-banner";
import { getCategories } from "@/lib/data/api";
import { getPublicDiscordInviteUrl } from "@/lib/data/discord-admin";
import { getSiteUrl } from "@/lib/utils";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});

const orbitron = Orbitron({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-brand",
  display: "swap",
});

const siteUrl = getSiteUrl();

const DEFAULT_ADSENSE_CLIENT_ID = "ca-pub-5055819087281911";
const rawAdsenseClientId = process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID?.trim();
const ADSENSE_CLIENT_ID = rawAdsenseClientId
  ? rawAdsenseClientId.startsWith("ca-pub-")
    ? rawAdsenseClientId
    : rawAdsenseClientId.startsWith("pub-")
    ? `ca-${rawAdsenseClientId}`
    : `ca-pub-${rawAdsenseClientId}`
  : DEFAULT_ADSENSE_CLIENT_ID;

export const metadata: Metadata = {
  title: {
    default: "Made By AI Games • Notícias de Games, Lançamentos e Ofertas no Brasil",
    template: "%s | Made By AI Games",
  },
  description:
    "Cobertura gamer em tempo real para o público brasileiro: notícias de PlayStation, Xbox, Nintendo e PC, datas de lançamento, fichas técnicas e alertas de jogos grátis.",
  keywords: [
    "Games",
    "Notícias Gamer",
    "PlayStation 5",
    "Xbox Series X",
    "Nintendo Switch 2",
    "PC Gaming",
    "Hardware",
    "Jogos Grátis",
    "Ofertas Gamer",
    "Made By AI Games",
  ],
  authors: [{ name: "Made By AI Games", url: `${siteUrl}/transparencia-editorial` }],
  creator: "Made By AI Games",
  publisher: "Made By AI Games",
  metadataBase: new URL(siteUrl),
  alternates: {
    types: {
      "application/rss+xml": `${siteUrl}/feed.xml`,
    },
  },
  other: {
    "google-adsense-account": ADSENSE_CLIENT_ID,
  },
  robots: {
    index: true,
    follow: true,
    "max-image-preview": "large",
    "max-snippet": -1,
    "max-video-preview": -1,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: "/",
    siteName: "Made By AI Games",
    title: "Made By AI Games • Notícias de Games, Lançamentos e Ofertas no Brasil",
    description:
      "Notícias de games, resumos objetivos, fichas técnicas e alertas de promoções e jogos grátis no Brasil.",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "Made By AI Games",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Made By AI Games • Notícias de Games, Lançamentos e Ofertas no Brasil",
    description: "Cobertura gamer ágil com notícias, fichas técnicas e alertas de ofertas no Brasil.",
    site: "@MadeByAiGames",
    creator: "@MadeByAiGames",
    images: ["/og-image.png"],
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [categories, discordInviteUrl] = await Promise.all([
    getCategories(),
    getPublicDiscordInviteUrl(),
  ]);
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script
          async
          src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT_ID}`}
          crossOrigin="anonymous"
        />
      </head>
      <body
        className={`${inter.variable} ${outfit.variable} ${orbitron.variable} font-sans min-h-screen flex flex-col bg-zinc-50 dark:bg-gamer-950 text-zinc-900 dark:text-zinc-100 antialiased selection:bg-brand-purple selection:text-white transition-colors duration-200`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem
          disableTransitionOnChange={false}
        >
          <div className="flex flex-col min-h-screen">
            <Header categories={categories} discordInviteUrl={discordInviteUrl} />
            <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
              {children}
            </main>
            <Footer discordInviteUrl={discordInviteUrl} />
            <CookieConsentBanner />
          </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
