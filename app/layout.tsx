import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import './globals.css'
import { ThemeProvider } from '@/components/theme-provider'
import { PwaProvider } from '@/components/pwa/pwa-provider'
import { Toaster } from '@/components/ui/sonner'

const geist = Geist({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
})

const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
})

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f4f7f5' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0b0b' },
  ],
}

export const metadata: Metadata = {
  metadataBase: new URL('https://erp.netgainstudio.com'),
  applicationName: 'Netgain Portal',
  title: {
    default: 'Netgain Portal',
    template: '%s — Netgain Portal',
  },
  description: 'Netgain Portal is the client workspace for tracking projects, reviewing quotations and agreements, paying invoices, and collaborating with Netgain Studio.',
  keywords: ['Netgain Portal', 'client portal', 'project tracking', 'invoices', 'quotations', 'Netgain Studio'],
  authors: [{ name: 'Netgain Studio', url: 'https://netgainstudio.com' }],
  creator: 'Netgain Studio',
  publisher: 'Netgain Studio',
  icons: {
    icon: [
      { url: '/favicon.ico' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Netgain Portal',
  },
  manifest: '/manifest.json',
  verification: {
    google: 'D7qWDNT68YGOdIE0m9ENaThUbJunjeMfJobGGDhxC58',
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: 'https://erp.netgainstudio.com',
    siteName: 'Netgain Portal',
    title: 'Netgain Portal',
    description: 'Netgain Portal is the client workspace for tracking projects, reviewing quotations and agreements, paying invoices, and collaborating with Netgain Studio.',
    images: [
      {
        url: '/logo.png',
        width: 512,
        height: 512,
        alt: 'Netgain Portal',
      },
    ],
  },
  twitter: {
    card: 'summary',
    title: 'Netgain Portal',
    description: 'Netgain Portal is the client workspace for tracking projects, reviewing quotations and agreements, paying invoices, and collaborating with Netgain Studio.',
    images: ['/logo.png'],
    creator: '@netgainstudio',
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geist.variable} ${geistMono.variable}`} suppressHydrationWarning>
      {/* Extensions such as Grammarly add attributes to body before hydration. */}
      <body className="font-sans antialiased" suppressHydrationWarning>
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} disableTransitionOnChange>
          <PwaProvider>
            {children}
            <Toaster richColors closeButton position="bottom-right" />
          </PwaProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
