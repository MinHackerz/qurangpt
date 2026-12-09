import './globals.css';
import type { Metadata, Viewport } from 'next';
import { ThemeProvider, themeInitScript } from './contexts/ThemeContext';

// Fonts are loaded via globals.css (Google Fonts) and exposed as CSS variables there.

const description =
  'QuranGPT is an AI-powered Islamic knowledge base that answers your questions from the Holy Quran, supported by relevant verses, tafsir and hadith.';

export const metadata: Metadata = {
  metadataBase: new URL('https://quran-gpt.netlify.app'),
  title: 'QuranGPT – Guidance from the Holy Quran',
  description,
  manifest: '/manifest.json',
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 },
  },
  verification: {
    // Both tokens were previously emitted (one statically, one client-side); keep both.
    google: ['pjFBcUhiuE4esK2biRVNFKN4IEWJ8v0h1KRznI9HPJ0', 'NGBfty7J9MyQwQ5DT-wvArocgpJC72IXOrH4M1IIJAs'],
    other: { 'msvalidate.01': '5CC4429FDE08444C1CB98ECB946F1E2C' },
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'QuranGPT',
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-16x16.png', sizes: '16x16', type: 'image/png' },
    ],
    apple: '/icons/icon-192x192.png',
  },
  openGraph: {
    title: 'QuranGPT',
    description,
    url: 'https://quran-gpt.netlify.app/',
    siteName: 'QuranGPT – Guidance from the Holy Quran',
    images: ['https://quran-gpt.netlify.app/QuranGPT-Thumbnail.png'],
    type: 'website',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f9fafb' },
    { media: '(prefers-color-scheme: dark)', color: '#030712' }
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Apply the saved theme before first paint to avoid a flash */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <ThemeProvider>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
